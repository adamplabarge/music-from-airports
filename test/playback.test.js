import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayback } from '../src/playback.js';

const config = { centerNote: 'C3', maxNote: 'B6', scale: ['major pentatonic'], channels: [1, 2] };
const weather = { temperature: 10, windSpeed: 0, relativeHumidity: 50 };

test('playback schedules on the clock grid, updates on phrase boundaries, and releases on stop', () => {
  let tick = 0;
  const sent = [];
  let flights = { airborne: 0, climbing: 0, descending: 0 };
  const output = {
    noteOn(channel, note) { sent.push({ tick, channel, note, on: true }); },
    noteOff(channel, note) { sent.push({ tick, channel, note, on: false }); }
  };
  const playback = createPlayback(output, config, () => weather, () => config.scale[0], () => flights, false, () => {}, () => 0.5);
  for (; tick < 673; tick++) {
    if (tick === 1) flights = { airborne: 0, climbing: 4, descending: 2 };
    playback.tick();
  }
  assert.deepEqual(sent.filter((event) => event.on).map((event) => event.tick), [0, 0, 384, 384, 480, 576, 576, 672]);
  assert.deepEqual(sent.filter((event) => !event.on).slice(0, 2).map((event) => event.tick), [383, 383]);
  const activeCount = sent.filter((event) => event.on).length - sent.filter((event) => !event.on).length;
  playback.stop();
  assert.equal(activeCount, 2);
  assert.equal(sent.filter((event) => !event.on).length, sent.filter((event) => event.on).length);
});

test('delayed notes wait for their timer, are cancelled on stop, and report send failures', () => {
  const queued = [];
  const cancelled = [];
  const timers = {
    setTimeout(callback, ms) { queued.push({ callback, ms }); return queued.length; },
    clearTimeout(id) { cancelled.push(id); }
  };
  let sent = 0;
  let fail = false;
  const output = {
    noteOn() { if (fail) throw new Error('port gone'); sent++; },
    noteOff() {}
  };
  const playback = createPlayback(output, config, () => weather, () => config.scale[0],
    () => ({ airborne: 20, climbing: 2, descending: 2 }), false, () => {}, () => 0.5, timers);
  for (let tick = 0; tick <= 192; tick++) playback.tick();
  assert.equal(sent, 2);
  assert.deepEqual(queued.map((timer) => timer.ms), [13, 13]);
  queued[0].callback();
  assert.equal(sent, 3);
  playback.stop();
  assert.deepEqual(cancelled, [2]);
  fail = true;
  queued[1].callback();
  assert.throws(() => playback.tick(), /port gone/);
});

test('once plays the first voice before the others and signals completion after note-offs', () => {
  let tick = 0;
  const sent = [];
  let complete = false;
  const output = {
    noteOn(channel) { sent.push([tick, channel, 'on']); },
    noteOff(channel) { sent.push([tick, channel, 'off']); }
  };
  const playback = createPlayback(output, config, () => weather, () => config.scale[0],
    () => ({ airborne: 0, climbing: 0, descending: 0 }), true, () => { complete = true; }, () => 0.5);
  for (; tick < 48; tick++) playback.tick();
  assert.deepEqual(sent, [[0, 1, 'on'], [23, 1, 'off'], [24, 2, 'on'], [47, 2, 'off']]);
  assert.equal(complete, true);
});
