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
