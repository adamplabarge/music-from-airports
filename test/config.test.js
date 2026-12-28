import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.js';

test('airport catalog provides at least 52 valid airport definitions', async () => {
  const airports = JSON.parse(await readFile('airports.json', 'utf8'));
  assert.ok(Object.keys(airports).length >= 52);
  for (const [code, airport] of Object.entries(airports)) {
    assert.match(code, /^[A-Z]{3}$/);
    assert.ok(typeof airport.name === 'string' && airport.name.trim());
    assert.match(airport.station, /^[A-Z0-9]{4}$/);
    assert.ok(Number.isFinite(airport.latitude) && Math.abs(airport.latitude) <= 90);
    assert.ok(Number.isFinite(airport.longitude) && Math.abs(airport.longitude) <= 180);
  }
});

test('resolves supported airport codes and rejects obsolete or unknown stations', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'airport-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  for (const [airport, station] of [['PDX', 'KPDX'], ['SFO', 'KSFO'], ['LAX', 'KLAX']]) {
    await writeFile(path, JSON.stringify({ ...config, airport }));
    assert.equal((await loadConfig(path)).airportDetails.station, station);
  }
  for (const airport of ['KPDX', 'pdx', 'ZZZ', '__proto__', null]) {
    await writeFile(path, JSON.stringify({ ...config, airport }));
    await assert.rejects(loadConfig(path), /airport/);
  }
  delete config.airport;
  config.station = 'KPDX';
  await writeFile(path, JSON.stringify(config));
  await assert.rejects(loadConfig(path), /replace the old station/);
});

test('clock beat count defaults for existing configs and rejects invalid values', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  delete config.clockBeatsPerNote;
  await writeFile(path, JSON.stringify(config));
  assert.equal((await loadConfig(path)).clockBeatsPerNote, 16);
  for (const value of [0, 33, 1.5, '16', null]) {
    await writeFile(path, JSON.stringify({ ...config, clockBeatsPerNote: value }));
    await assert.rejects(loadConfig(path), /clockBeatsPerNote/);
  }
  await writeFile(path, JSON.stringify({ ...config, clockBeatsPerNote: 8 }));
  assert.equal((await loadConfig(path)).clockBeatsPerNote, 8);
});

test('accepts one to sixteen distinct MIDI channels and rejects invalid channel lists', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'channel-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  for (const channels of [[10], [1, 2, 10], Array.from({ length: 16 }, (_, index) => index + 1)]) {
    await writeFile(path, JSON.stringify({ ...config, channels }));
    assert.deepEqual((await loadConfig(path)).channels, channels);
  }
  for (const channels of [[], [0], [17], [1, 1], [1, 2, 1], [1.5], ['10'], null]) {
    await writeFile(path, JSON.stringify({ ...config, channels }));
    await assert.rejects(loadConfig(path), /channels/);
  }
});

test('polling interval accepts four minutes but rejects shorter intervals', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'poll-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  for (const pollMinutes of [4, 4.5, 1440]) {
    await writeFile(path, JSON.stringify({ ...config, pollMinutes }));
    assert.equal((await loadConfig(path)).pollMinutes, pollMinutes);
  }
  for (const pollMinutes of [3.99, 0, 1441, '4', null]) {
    await writeFile(path, JSON.stringify({ ...config, pollMinutes }));
    await assert.rejects(loadConfig(path), /pollMinutes must be between 4 and 1440/);
  }
});

test('clock divider defaults to two and rejects invalid values', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  delete config.clockDivider;
  await writeFile(path, JSON.stringify(config));
  assert.equal((await loadConfig(path)).clockDivider, 2);
  for (const value of [0, -1, 1.5, 33, '2', null]) {
    await writeFile(path, JSON.stringify({ ...config, clockDivider: value }));
    await assert.rejects(loadConfig(path), /clockDivider/);
  }
  for (const value of [1, 4, 32]) {
    await writeFile(path, JSON.stringify({ ...config, clockDivider: value }));
    assert.equal((await loadConfig(path)).clockDivider, value);
  }
});

test('maximum note defaults safely and must leave enough notes for both voices', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  delete config.maxNote;
  await writeFile(path, JSON.stringify(config));
  assert.equal((await loadConfig(path)).maxNote, 'C4');
  for (const value of ['not a note', 'C10', null, 'C1']) {
    await writeFile(path, JSON.stringify({ ...config, maxNote: value }));
    await assert.rejects(loadConfig(path), /maxNote/);
  }
  await writeFile(path, JSON.stringify({ ...config, maxNote: 'G2' }));
  assert.equal((await loadConfig(path)).maxNote, 'G2');
});

test('validates every configured scale and supports legacy single-scale configs', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  for (const scale of [[], ['major pentatonic', 'not a scale'], [null], null]) {
    await writeFile(path, JSON.stringify({ ...config, scale }));
    await assert.rejects(loadConfig(path), /scale/i);
  }
  await writeFile(path, JSON.stringify({ ...config, maxNote: 'F1', scale: ['major', 'major pentatonic'] }));
  await assert.rejects(loadConfig(path), /major pentatonic/);
  await writeFile(path, JSON.stringify({ ...config, scale: 'dorian' }));
  assert.deepEqual((await loadConfig(path)).scale, ['dorian']);
  await writeFile(path, JSON.stringify({ ...config, scale: ['major pentatonic', 'dorian'] }));
  assert.deepEqual((await loadConfig(path)).scale, ['major pentatonic', 'dorian']);
});
