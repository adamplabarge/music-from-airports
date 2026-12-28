import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import JZZ from 'jzz';
import { openOutput, resolvePort, resolvePorts } from '../src/midi.js';
import { playClock } from '../src/clock.js';

test('resolves an output by its listed number or exact name', () => {
  const ports = ['Interface port 4', 'Interface port 1'];
  assert.equal(resolvePort(ports, 1), 'Interface port 4');
  assert.equal(resolvePort(ports, 'Interface port 1'), 'Interface port 1');
  assert.throws(() => resolvePort(ports, 3), /not found/);
  assert.throws(() => resolvePort(ports, 'missing'), /not found/);
  assert.throws(() => resolvePort(['same', 'same'], 1), /ambiguous/);
});

test('routes MIDI channels to the selected virtual output', async () => {
  const received = [];
  JZZ.addMidiOut('Weather test first', JZZ.Widget({
    _receive: (message) => received.push(['first', ...message])
  }));
  JZZ.addMidiOut('Weather test second', JZZ.Widget({
    _receive: (message) => received.push(['second', ...message])
  }));
  const engine = await JZZ();
  const names = engine.info().outputs.map((port) => port.name);
  const index = names.indexOf('Weather test second') + 1;
  assert.ok(index > 0);
  const output = await openOutput(index);
  output.noteOn(1, 60, 72);
  output.noteOn(2, 64, 72);
  output.noteOn(10, 65, 80);
  output.noteOn(16, 67, 96);
  output.noteOff(1, 60);
  output.noteOff(2, 64);
  output.noteOff(10, 65);
  output.noteOff(16, 67);
  await output.close();
  assert.deepEqual(received, [
    ['second', 0x90, 60, 72],
    ['second', 0x91, 64, 72],
    ['second', 0x99, 65, 80],
    ['second', 0x9f, 67, 96],
    ['second', 0x80, 60, 64],
    ['second', 0x81, 64, 64],
    ['second', 0x89, 65, 64],
    ['second', 0x8f, 67, 64]
  ]);
});

test('routes identical notes and a paced clock to every selected output', { timeout: 5000 }, async () => {
  const received = [];
  JZZ.addMidiOut('Weather multi first', JZZ.Widget({
    _receive: (message) => received.push(['first', ...message])
  }));
  JZZ.addMidiOut('Weather multi second', JZZ.Widget({
    _receive: (message) => received.push(['second', ...message])
  }));
  const output = await openOutput('Weather multi first, Weather multi second');
  output.noteOn(1, 60, 72);
  output.noteOn(2, 64, 80);
  output.noteOff(1, 60);
  output.noteOff(2, 64);
  const controller = new AbortController();
  let ticks = 0;
  const start = performance.now();
  await playClock({
    clockStart: () => output.clockStart(),
    clockTick() {
      output.clockTick();
      if (++ticks === 8) controller.abort();
    },
    clockStop: () => output.clockStop()
  }, () => ({ windSpeed: 60 }), 16, 2, controller.signal);
  assert.ok(performance.now() - start >= 90);
  await output.close();
  for (const name of ['first', 'second']) {
    assert.deepEqual(received.filter((message) => message[0] === name), [
      [name, 0x90, 60, 72],
      [name, 0x91, 64, 80],
      [name, 0x80, 60, 64],
      [name, 0x81, 64, 64],
      [name, 0xfa],
      ...Array.from({ length: 8 }, () => [name, 0xf8]),
      [name, 0xfc]
    ]);
  }
});

test('switches scale on successful polls, keeps it on failure, and stops the clock', () => {
  const preload = `
    import timers from 'node:timers/promises';
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const sleep = timers.setTimeout;
    timers.setTimeout = (delay, value, options) => sleep(delay >= 300000 ? 20 : delay, value, options);
    const readFile = fs.readFile;
    fs.readFile = async (path, ...args) => {
      const contents = await readFile(path, ...args);
      if (path !== 'config.json') return contents;
      const config = JSON.parse(contents);
      config.scale = ['major pentatonic', 'dorian'];
      config.clockDivider = 4;
      config.channels = [1, 2, 10];
      return JSON.stringify(config);
    };
    Math.random = () => 0;
    syncBuiltinESMExports();
    let requests = 0;
    let aircraftRequests = 0;
    globalThis.fetch = async (url) => {
      if (url.startsWith('https://api.adsb.lol/')) {
        aircraftRequests++;
        if (aircraftRequests === 2) return { ok: false, status: 500 };
        const aircraft = { lat: 45, lon: -122, alt_baro: 1000, seen_pos: 1, baro_rate: 500 };
        return { ok: true, json: async () => ({
          now: aircraftRequests === 3 ? 1 : Date.now(),
          ac: Array.from({ length: aircraftRequests }, () => aircraft)
        }) };
      }
      requests++;
      if (requests === 4) {
        setTimeout(() => process.kill(process.pid, 'SIGINT'), 5);
        return { ok: false, status: 500 };
      }
      return { ok: true, json: async () => ({ properties: {
        timestamp: new Date(requests === 3 ? 0 : Date.now()).toISOString(), textDescription: 'Cloudy',
        temperature: { unitCode: 'wmoUnit:degC', value: 10 },
        windSpeed: { unitCode: 'wmoUnit:km_h-1', value: requests === 1 ? 0 : 60 },
        relativeHumidity: { unitCode: 'wmoUnit:percent', value: 80 }
      } }) };
    };
  `;
  const result = execFileSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(preload)}`, 'src/index.js'
  ], { encoding: 'utf8', stdio: 'pipe', timeout: 5000 });
  assert.equal((result.match(/KPDX .*Cloudy/g) || []).length, 4);
  assert.deepEqual(result.match(/MIDI clock: [\d.]+ BPM/g), [
    'MIDI clock: 13.3 BPM', 'MIDI clock: 33.3 BPM', 'MIDI clock: 33.3 BPM', 'MIDI clock: 33.3 BPM'
  ]);
  assert.deepEqual(result.match(/Scale: [^\n]+/g), [
    'Scale: major pentatonic', 'Scale: dorian', 'Scale: major pentatonic', 'Scale: major pentatonic'
  ]);
  assert.deepEqual(result.match(/\d+ airborne, \d+ climbing, \d+ descending/g), [
    '1 airborne, 1 climbing, 0 descending', '1 airborne, 1 climbing, 0 descending',
    '1 airborne, 1 climbing, 0 descending', '4 airborne, 4 climbing, 0 descending'
  ]);
  assert.equal((result.match(/\[simulated\] MIDI clock start/g) || []).length, 1);
  assert.equal((result.match(/\[simulated\] MIDI clock stop/g) || []).length, 1);

  const oncePreload = `${preload.replace('config.clockDivider = 4;', 'config.clockDivider = 1;')}
    timers.setTimeout = (delay, value, options) => sleep(1, value, options);
    syncBuiltinESMExports();
  `;
  const once = execFileSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(oncePreload)}`, 'src/index.js', '--once'
  ], { encoding: 'utf8', stdio: 'pipe', timeout: 5000 });
  assert.equal((once.match(/\[simulated\] MIDI clock start/g) || []).length, 1);
  assert.equal((once.match(/\[simulated\] MIDI clock stop/g) || []).length, 1);
  assert.deepEqual(once.match(/\[simulated\] channel [12] note (?:on|off)/g), [
    '[simulated] channel 1 note on',
    '[simulated] channel 1 note off',
    '[simulated] channel 2 note on',
    '[simulated] channel 2 note off'
  ]);
  assert.match(once, /\[simulated\] channel 1 note on \d+ velocity 112/);
  assert.match(once, /\[simulated\] channel 2 note on \d+ velocity 112/);
  assert.match(once, /\[simulated\] channel 10 note on \d+ velocity 112/);
  assert.match(once, /\[simulated\] channel 10 note off \d+/);

  for (const channels of [[10], Array.from({ length: 16 }, (_, index) => index + 1)]) {
    const channelPreload = oncePreload.replace('config.channels = [1, 2, 10];', `config.channels = ${JSON.stringify(channels)};`);
    const playback = execFileSync(process.execPath, [
      '--import', `data:text/javascript,${encodeURIComponent(channelPreload)}`, 'src/index.js', '--once'
    ], { encoding: 'utf8', stdio: 'pipe', timeout: 5000 });
    for (const channel of channels) {
      assert.match(playback, new RegExp(`\\[simulated\\] channel ${channel} note on \\d+ velocity \\d+`));
      assert.match(playback, new RegExp(`\\[simulated\\] channel ${channel} note off \\d+`));
    }
  }
});

test('plays notes when the initial weather observation lacks wind and a timestamp', () => {
  const preload = `
    import timers from 'node:timers/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const sleep = timers.setTimeout;
    timers.setTimeout = (delay, value, options) => sleep(1, value, options);
    syncBuiltinESMExports();
    globalThis.fetch = async (url) => url.startsWith('https://api.adsb.lol/')
      ? { ok: true, json: async () => ({ now: Date.now(), ac: [] }) }
      : { ok: true, json: async () => ({ properties: {
          temperature: { unitCode: 'wmoUnit:degC', value: 0 },
          windSpeed: { unitCode: 'wmoUnit:km_h-1', value: null },
          relativeHumidity: { unitCode: 'wmoUnit:percent', value: 80 }
        } }) };
  `;
  const result = spawnSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(preload)}`, 'src/index.js', '--once'
  ], { encoding: 'utf8', timeout: 5000 });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /KPDX observation has missing or invalid windSpeed/);
  assert.match(result.stderr, /KPDX observation has no valid timestamp/);
  assert.match(result.stdout, /KPDX unknown observation time: Unknown conditions; 0 C, wind 1 km\/h/);
  assert.match(result.stdout, /\[simulated\] channel 1 note on/);
  assert.match(result.stdout, /\[simulated\] MIDI clock stop/);
});

test('validates all selected outputs and preserves exact names containing commas', async () => {
  const received = [];
  JZZ.addMidiOut('Weather exact, output', JZZ.Widget({
    _receive: (message) => received.push([...message])
  }));
  const output = await openOutput('Weather exact, output');
  output.noteOn(1, 60, 72);
  await output.close();
  assert.deepEqual(received, [[0x90, 60, 72]]);
  const names = ['Weather exact, output', 'Weather multi first'];
  assert.deepEqual(resolvePorts(names, 'Weather exact, output'), ['Weather exact, output']);
  assert.throws(() => resolvePorts(names, 'Weather multi first,missing'), /not found/);
  assert.throws(() => resolvePorts(names, 'Weather multi first, '), /must not be empty/);
  assert.throws(() => resolvePorts(names, 'Weather multi first,Weather multi first'), /must not be repeated/);
  assert.throws(() => resolvePorts(['first', 'same', 'same'], 'first,same'), /ambiguous/);
});

test('rejects invalid and conflicting port arguments before fetching weather', () => {
  for (const args of [
    ['--port-index', '0'],
    ['--port-index', '1.5'],
    ['--port-index', '1', '--port', 'some port']
  ]) {
    assert.throws(() => execFileSync(process.execPath, ['src/index.js', ...args], { encoding: 'utf8', stdio: 'pipe' }),
      (error) => error.status === 1 && /port/i.test(error.stderr));
  }
});
