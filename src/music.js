import { Note, Scale } from '@tonaljs/tonal';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const TICKS_PER_BEAT = 24;
export const PHRASE_BEATS = 16;
const PHRASE_TICKS = PHRASE_BEATS * TICKS_PER_BEAT;

export function clockBpm(windSpeed, beatsPerNote, divider) {
  const referenceInterval = Math.round(18000 - clamp(windSpeed, 0, 60) * 180);
  return 60000 * beatsPerNote / (referenceInterval * divider);
}

export function chooseScale(scales, currentScale, random = Math.random) {
  const choices = scales.filter((scale) => scale !== currentScale);
  return choices.length ? choices[Math.floor(random() * choices.length)] : currentScale;
}

export function temperatureOctave(temperature) {
  return clamp(Math.floor((temperature - (-160 / 9)) / (500 / 9) * 8), 0, 7);
}

export function noteCounts(flights) {
  const left = clamp(flights.descending, 1, 4);
  const right = flights.climbing === 0 && flights.descending === 0
    ? 1 : Math.min(8, Math.max(1, flights.climbing, left + 1));
  return { right, left };
}

export function createPhrase(config, weather, scale, flights, random = Math.random) {
  if (!config.scale.includes(scale)) throw new Error(`Scale not configured: ${scale}`);
  const root = Note.get(config.centerNote).chroma;
  const pitchClasses = new Set(Scale.get(`${Note.get(config.centerNote).pc} ${scale}`).notes
    .map((note) => Note.get(note).chroma));
  const highestOctave = Math.min(7, Math.floor((Note.get(config.maxNote).midi - 11) / 12));
  let rightOctave = clamp(temperatureOctave(weather.temperature), 1, highestOctave);
  if (random() < 0.25) {
    rightOctave = clamp(rightOctave + (random() < 0.5 ? -1 : 1), 1, highestOctave);
  }
  const { right, left } = noteCounts(flights);
  const velocity = Math.round(50 + clamp(weather.relativeHumidity, 0, 100) * 77 / 100);
  const gateRatio = 1 - 0.75 * clamp(weather.windSpeed, 0, 60) / 60;
  const swingTicks = Math.round(3 * clamp(flights.airborne, 0, 20) / 20);
  const events = [];

  config.channels.forEach((channel, index) => {
    const isRight = channel === 1 || (channel !== 2 && index % 2 === 0);
    const count = isRight ? right : left;
    const octave = isRight ? rightOctave : rightOctave - 1;
    const choices = Array.from({ length: 12 }, (_, i) => octave * 12 + i)
      .filter((note) => pitchClasses.has(note % 12));
    const starts = Array.from({ length: count }, (_, i) => {
      const beat = Math.floor(i * PHRASE_BEATS / count);
      return beat * TICKS_PER_BEAT + (i === 0 ? 0 : Math.floor(random() * (swingTicks + 1)));
    });
    let previous;
    for (let i = 0; i < count; i++) {
      const available = choices.filter((note) => note !== previous);
      const note = !isRight && i === 0 ? octave * 12 + root
        : available[Math.floor(random() * available.length)];
      const slot = (starts[i + 1] ?? PHRASE_TICKS) - starts[i];
      const duration = Math.max(1, Math.min(slot - 1, Math.round(slot * gateRatio)));
      events.push({ channel, note, velocity, tick: starts[i], offTick: starts[i] + duration });
      previous = note;
    }
  });
  return events;
}
