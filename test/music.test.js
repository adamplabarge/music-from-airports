import test from 'node:test';
import assert from 'node:assert/strict';
import { Note, Scale } from '@tonaljs/tonal';
import { chooseScale, clockBpm, createPhrase, noteCounts, temperatureOctave } from '../src/music.js';

const config = { centerNote: 'C3', maxNote: 'B6', scale: ['major pentatonic', 'dorian'], channels: [1, 2, 10] };
const weather = { temperature: 10, windSpeed: 0, relativeHumidity: 50 };
const flights = { airborne: 0, climbing: 0, descending: 0 };
const phrase = (observation = weather, traffic = flights, random = () => 0.5, settings = config) =>
  createPhrase(settings, observation, settings.scale[0], traffic, random);

test('temperature divides -17.78 to 37.78 C into eight clamped bands', () => {
  const min = -160 / 9;
  const width = (500 / 9) / 8;
  for (let i = 0; i < 8; i++) {
    assert.equal(temperatureOctave(min + (i + 0.5) * width), i);
  }
  assert.equal(temperatureOctave(-100), 0);
  assert.equal(temperatureOctave(100), 7);
});

test('flight counts set per-phrase density with a busier right hand and bounded extremes', () => {
  assert.deepEqual(noteCounts(flights), { right: 1, left: 1 });
  assert.deepEqual(noteCounts({ climbing: 0, descending: 3 }), { right: 4, left: 3 });
  assert.deepEqual(noteCounts({ climbing: 7, descending: 1 }), { right: 7, left: 1 });
  assert.deepEqual(noteCounts({ climbing: 100, descending: 100 }), { right: 8, left: 4 });
  const events = phrase(weather, { airborne: 20, climbing: 2, descending: 3 });
  assert.equal(events.filter((event) => event.channel === 1).length, 4);
  assert.equal(events.filter((event) => event.channel === 2).length, 3);
  assert.equal(events.filter((event) => event.channel === 10).length, 4);
});

test('bass begins on the root one octave below melody and stays lower at boundaries', () => {
  for (const temperature of [-100, 10, 100]) {
    for (const random of [() => 0, () => 0.5, () => 0.999]) {
      const settings = { ...config, centerNote: 'Bb3', channels: [2, 1, 10] };
      const events = phrase({ ...weather, temperature }, { airborne: 10, climbing: 4, descending: 3 }, random, settings);
      const right = events.filter((event) => event.channel === 1);
      const left = events.filter((event) => event.channel === 2);
      const allowed = new Set(Scale.get('Bb major pentatonic').notes.map((note) => Note.get(note).chroma));
      assert.equal(left[0].note % 12, 10);
      assert.equal(Math.floor(right[0].note / 12), Math.floor(left[0].note / 12) + 1);
      assert.ok(Math.max(...left.map((event) => event.note)) < Math.min(...right.map((event) => event.note)));
      for (const event of events) {
        assert.ok(allowed.has(event.note % 12));
        assert.ok(event.note >= 0 && event.note <= 95);
      }
    }
  }
});

test('maxNote limits both octaves and octave variation stays adjacent', () => {
  const settings = { ...config, maxNote: 'C4' };
  for (const random of [() => 0, () => 0.5, () => 0.999]) {
    const events = phrase({ ...weather, temperature: 100 }, flights, random, settings);
    assert.ok(events.every((event) => event.note <= 60));
    const rightOctave = Math.floor(events.find((event) => event.channel === 1).note / 12);
    assert.ok(rightOctave >= 3 && rightOctave <= 4);
  }
});

test('octave variation moves both hands together by one octave', () => {
  const base = phrase(weather, flights, () => 0.5);
  const draws = [0, 0.9];
  const shifted = phrase(weather, flights, () => draws.shift() ?? 0.5);
  for (const channel of [1, 2]) {
    assert.equal(shifted.find((event) => event.channel === channel).note,
      base.find((event) => event.channel === channel).note + 12);
  }
});

test('wind shortens gates while calm gates nearly reach the next note', () => {
  const traffic = { airborne: 0, climbing: 4, descending: 2 };
  const right = phrase(weather, traffic).filter((event) => event.channel === 1);
  assert.equal(right[0].offTick, right[1].tick - 1);
  assert.equal(phrase({ ...weather, windSpeed: 60 }, traffic)[0].offTick, 24);
});

test('velocity follows humidity and moves with accents, swell and per-note variation', () => {
  const traffic = { airborne: 0, climbing: 4, descending: 2 };
  const right = (humidity, random, startBeat) => createPhrase(config, { ...weather, relativeHumidity: humidity },
    'dorian', traffic, random, startBeat).filter((event) => event.channel === 1).map((event) => event.velocity);
  assert.deepEqual(right(0, () => 0.5, 0), [55, 63, 71, 71]);
  assert.deepEqual(right(100, () => 0.5, 0), [97, 105, 113, 113]);
  assert.notDeepEqual(right(0, () => 0.5, 16), right(0, () => 0.5, 0));
  assert.equal(right(100, () => 0.999, 10)[0], 127);
  assert.equal(right(0, () => 0, 30)[0], 25);
});

test('airborne traffic delays later notes by at most 25 ms without moving them off the grid', () => {
  const traffic = { airborne: 100, climbing: 4, descending: 1 };
  const events = phrase(weather, traffic, () => 0.999).filter((event) => event.channel === 1);
  assert.deepEqual(events.map((event) => event.tick), [0, 96, 192, 288]);
  assert.deepEqual(events.map((event) => event.delayMs), [0, 25, 25, 25]);
  assert.ok(phrase(weather, { ...traffic, airborne: 0 }, () => 0.999).every((event) => event.delayMs === 0));
});

test('scale choice and wind-based clock retain their behavior', () => {
  assert.equal(chooseScale(config.scale, 'dorian', () => 0), 'major pentatonic');
  assert.equal(chooseScale(['dorian'], 'dorian'), 'dorian');
  assert.ok(Math.abs(clockBpm(0, 16, 2) - 26.666667) < 0.001);
  assert.ok(Math.abs(clockBpm(60, 16, 2) - 66.666667) < 0.001);
  assert.equal(clockBpm(100, 16, 2), clockBpm(60, 16, 2));
});
