import test from 'node:test';
import assert from 'node:assert/strict';
import { Note, Scale } from '@tonaljs/tonal';
import { chooseScale, clockBpm, createVoice as createFlightVoice, initialVoiceOffset } from '../src/music.js';

const config = { centerNote: 'C5', scale: ['major pentatonic'], maxNote: 'G9' };
const weather = { temperature: 12, windSpeed: 10, relativeHumidity: 50 };
const noFlights = { airborne: 0, climbing: 0, descending: 0 };
const createVoice = (settings, voiceIndex, random) => {
  const next = createFlightVoice(settings, voiceIndex, random);
  return (observation, scale = settings.scale[0]) => next(observation, scale, noFlights);
};

test('voices choose scale notes without repeating any of their last three notes', () => {
  const allowed = new Set(Scale.get('C major pentatonic').notes.map((note) => Note.get(note).chroma));
  for (const voiceIndex of [0, 1]) {
    const next = createVoice(config, voiceIndex, () => 0.5);
    const recent = [];
    for (let i = 0; i < 100; i++) {
      const { note } = next(weather);
      assert.ok(allowed.has(Note.get(Note.fromMidi(note)).chroma));
      assert.ok(!recent.includes(note), `${note} repeated too soon`);
      recent.push(note);
      if (recent.length > 3) recent.shift();
    }
  }
});

test('flat-key scales work with MIDI pitch classes', () => {
  const next = createVoice({ centerNote: 'Bb4', scale: ['major pentatonic'], maxNote: 'G9' }, 0, () => 0);
  const allowed = new Set(Scale.get('Bb major pentatonic').notes.map((note) => Note.get(note).chroma));
  for (let i = 0; i < 20; i++) {
    assert.ok(allowed.has(Note.get(Note.fromMidi(next(weather).note)).chroma));
  }
});

test('voices extend an octave lower while respecting the shared pitch ceiling', () => {
  const settings = { centerNote: 'C3', scale: ['major pentatonic'], maxNote: 'C4' };
  assert.equal(createVoice(settings, 0, () => 0)(weather).note, 24);
  assert.equal(createVoice(settings, 1, () => 0)(weather).note, 12);
  assert.equal(createVoice(settings, 0, () => 1 - Number.EPSILON)(weather).note, 60);
  assert.equal(createVoice({ ...settings, maxNote: 'G2' }, 0, () => 1 - Number.EPSILON)(weather).note, 43);
  for (const voiceIndex of [0, 1]) {
    const next = createVoice({ ...settings, maxNote: 'G2' }, voiceIndex);
    for (let i = 0; i < 100; i++) {
      assert.ok(next({ ...weather, temperature: 100 }).note <= 43);
    }
  }
});

test('low centers never produce notes below the MIDI range', () => {
  const next = createVoice({ centerNote: 'C1', scale: ['major pentatonic'], maxNote: 'C4' }, 1, () => 0);
  assert.equal(next(weather).note, 0);
});

test('chooses a random different scale when another is available', () => {
  const scales = ['major pentatonic', 'minor pentatonic', 'dorian'];
  assert.equal(chooseScale(scales, undefined, () => 0.99), 'dorian');
  assert.equal(chooseScale(scales, 'minor pentatonic', () => 0), 'major pentatonic');
  assert.equal(chooseScale(scales, 'minor pentatonic', () => 0.99), 'dorian');
  assert.equal(chooseScale(['dorian'], 'dorian'), 'dorian');
  assert.equal(chooseScale(['dorian', 'dorian'], 'dorian'), 'dorian');
});

test('scale changes affect the next notes while preserving recent-note avoidance', () => {
  const settings = { centerNote: 'C3', scale: ['major pentatonic', 'dorian'], maxNote: 'C4' };
  for (const voiceIndex of [0, 1]) {
    const next = createVoice(settings, voiceIndex, () => 0);
    const recent = [];
    for (let i = 0; i < 20; i++) {
      const scale = settings.scale[i % 2];
      const allowed = new Set(Scale.get(`C ${scale}`).notes.map((note) => Note.get(note).chroma));
      const { note } = next(weather, scale);
      assert.ok(allowed.has(Note.get(Note.fromMidi(note)).chroma));
      assert.ok(!recent.includes(note));
      assert.ok(note <= 60);
      recent.push(note);
      if (recent.length > 3) recent.shift();
    }
    assert.throws(() => next(weather, 'unconfigured'), /Scale not configured/);
  }
});

test('wind controls spacing and humidity controls duration within safe bounds', () => {
  const next = createVoice(config, 0, () => 0.5);
  const calm = next({ ...weather, windSpeed: 0, relativeHumidity: 0 });
  const windy = next({ ...weather, windSpeed: 100, relativeHumidity: 200 });
  assert.equal(calm.intervalMs, 28650);
  assert.equal(calm.durationMs, 4800);
  assert.equal(windy.intervalMs, 24750);
  assert.equal(windy.durationMs, 12000);
  assert.ok(windy.durationMs < windy.intervalMs);
  assert.equal(next({ ...weather, relativeHumidity: 50 }).durationMs, 8400);
});

test('note timing varies between voices and successive notes within wind-dependent bounds', () => {
  const calm = { ...weather, windSpeed: -10 };
  const windy = { ...weather, windSpeed: 100 };
  const lower = createVoice(config, 0, () => 0);
  const upper = createVoice(config, 1, () => 1 - Number.EPSILON);
  assert.equal(lower(calm).intervalMs, 25650);
  assert.equal(upper(calm).intervalMs, 35250);
  assert.equal(lower(windy).intervalMs, 18150);
  assert.equal(upper(windy).intervalMs, 27750);

  const draws = [0.5, 0, 0.5, 0.5, 0.75, 0.5];
  const next = createVoice(config, 0, () => draws.shift());
  assert.equal(next(weather).intervalMs, 25450);
  assert.equal(next(weather).intervalMs, 31075);
});

test('clock tempo retains its wind mapping and configured scale factor', () => {
  assert.ok(Math.abs(clockBpm(0, 16, 2) - 26.666667) < 0.001);
  assert.ok(Math.abs(clockBpm(60, 16, 2) - 66.666667) < 0.001);
  assert.equal(clockBpm(-10, 16, 2), clockBpm(0, 16, 2));
  assert.equal(clockBpm(100, 16, 2), clockBpm(60, 16, 2));
  assert.equal(clockBpm(30, 8, 2), clockBpm(30, 16, 2) / 2);
  assert.equal(clockBpm(30, 16, 1), clockBpm(30, 16, 2) * 2);
  assert.equal(clockBpm(30, 16, 4), clockBpm(30, 16, 2) / 2);
  assert.ok(Math.abs(clockBpm(30, 16, 2) - 480000 / 12600) < 1e-10);
});

test('the second voice starts on a later beat after the first gate ends', () => {
  assert.equal(initialVoiceOffset(0, 16, 2, 6000, () => 0), 6750);
  assert.equal(initialVoiceOffset(0, 16, 2, 6000, () => 1 - Number.EPSILON), 33750);
  assert.equal(initialVoiceOffset(60, 16, 2, 15000, () => 0), 15300);
  assert.ok(initialVoiceOffset(60, 1, 1, 15000, () => 0) > 15000);
});

test('temperature shifts the weighted choice towards higher notes', () => {
  const cold = createVoice(config, 0, () => 0.5)({ ...weather, temperature: -4 });
  const warm = createVoice(config, 0, () => 0.5)({ ...weather, temperature: 28 });
  assert.ok(warm.note > cold.note);
});

test('flight activity biases the two voices in opposite directions and shortens spacing', () => {
  const flights = { airborne: 20, climbing: 12, descending: 12 };
  for (const voiceIndex of [0, 1]) {
    const quiet = createFlightVoice(config, voiceIndex, () => 0.5)(weather, config.scale[0], noFlights);
    const busy = createFlightVoice(config, voiceIndex, () => 0.5)(weather, config.scale[0], flights);
    assert.equal(busy.intervalMs, quiet.intervalMs - 5000);
    assert.equal(busy.durationMs, quiet.durationMs);
    assert.equal(quiet.velocity, 48);
    assert.equal(busy.velocity, 96);
    assert.ok(voiceIndex === 0 ? busy.note > quiet.note : busy.note < quiet.note);
    const capped = createFlightVoice(config, voiceIndex, () => 0.5)(
      weather, config.scale[0], { airborne: 100, climbing: 100, descending: 100 });
    assert.deepEqual(capped, busy);
  }
  const fastest = createFlightVoice(config, 0, () => 0)(
    { ...weather, windSpeed: 60, relativeHumidity: 100 }, config.scale[0], flights);
  assert.equal(fastest.intervalMs, 14500);
  assert.equal(fastest.durationMs, 9000);
});

test('halves the silence between notes without shortening long gates', () => {
  const draws = [0.5, 0, 1 - Number.EPSILON];
  const event = createFlightVoice(config, 0, () => draws.shift())(
    { ...weather, windSpeed: 60, relativeHumidity: 100 }, config.scale[0],
    { airborne: 20, climbing: 0, descending: 0 });
  assert.equal(event.durationMs, 15000);
  assert.equal(event.intervalMs, 17500);
  assert.equal(event.intervalMs - event.durationMs, (20000 - event.durationMs) / 2);
});

test('velocity follows each voice\'s directional aircraft count within MIDI bounds', () => {
  const flights = { airborne: 10, climbing: 3, descending: 7 };
  const upper = createFlightVoice(config, 0, () => 0.5);
  const lower = createFlightVoice(config, 1, () => 0.5);
  assert.equal(upper(weather, config.scale[0], flights).velocity, 60);
  assert.equal(lower(weather, config.scale[0], flights).velocity, 76);
  assert.equal(upper(weather, config.scale[0], { ...flights, climbing: -1 }).velocity, 48);
  assert.equal(lower(weather, config.scale[0], { ...flights, descending: 20 }).velocity, 96);
});

test('gate durations vary independently for voices and successive notes', () => {
  const draws = [0.5, 0.5, 0, 0.5, 0.5, 1 - Number.EPSILON];
  const next = createVoice(config, 0, () => draws.shift());
  assert.equal(next(weather).durationMs, 6300);
  assert.equal(next(weather).durationMs, 10500);
  assert.equal(createVoice(config, 1, () => 0)(weather).durationMs, 6300);
  assert.equal(createVoice(config, 1, () => 1 - Number.EPSILON)(weather).durationMs, 10500);
});
