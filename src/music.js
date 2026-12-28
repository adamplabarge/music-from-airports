import { Note, Scale } from '@tonaljs/tonal';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function clockBpm(windSpeed, beatsPerNote, divider) {
  const referenceInterval = Math.round(18000 - clamp(windSpeed, 0, 60) * 180);
  return 60000 * beatsPerNote / (referenceInterval * divider);
}

export function initialVoiceOffset(windSpeed, beatsPerNote, divider, firstDurationMs, random = Math.random) {
  const beatMs = 60000 / clockBpm(windSpeed, beatsPerNote, divider);
  const earliestBeat = Math.floor(firstDurationMs / beatMs) + 1;
  const latestBeat = Math.max(earliestBeat, beatsPerNote - 1);
  const beat = earliestBeat + Math.floor(random() * (latestBeat - earliestBeat + 1));
  return Math.max(firstDurationMs + 1, Math.round(beat * beatMs));
}

export function chooseScale(scales, currentScale, random = Math.random) {
  const choices = scales.filter((scale) => scale !== currentScale);
  return choices.length ? choices[Math.floor(random() * choices.length)] : currentScale;
}

export function notesForVoice(config, voiceIndex, scale) {
  const center = Note.get(config.centerNote).midi - voiceIndex * 12;
  const pitchClasses = new Set(Scale.get(`${Note.get(config.centerNote).pc} ${scale}`).notes
    .map((note) => Note.get(note).chroma));
  const lowest = Math.max(0, center - 24);
  const highest = Math.min(127, center + 12, Note.get(config.maxNote).midi);
  const notes = [];
  for (let midi = lowest; midi <= highest; midi++) {
    if (pitchClasses.has(Note.get(Note.fromMidi(midi)).chroma)) notes.push(midi);
  }
  if (notes.length < 4) {
    throw new Error(`maxNote must allow at least four notes of ${scale} for each voice; adjust maxNote, centerNote or scale`);
  }
  return notes;
}

export function createVoice(config, voiceIndex, random = Math.random) {
  const center = Note.get(config.centerNote).midi - voiceIndex * 12;
  const scales = new Map(config.scale.map((scale) => [scale, notesForVoice(config, voiceIndex, scale)]));
  const recent = [];
  let previous = center;

  return (weather, scale, flights) => {
    const directionalCount = voiceIndex === 0 ? flights.climbing : flights.descending;
    const target = center + clamp((weather.temperature - 12) / 2, -8, 8) +
      clamp(directionalCount, 0, 12) * (voiceIndex === 0 ? 0.5 : -0.5);
    const notes = scales.get(scale);
    if (!notes) throw new Error(`Scale not configured: ${scale}`);
    const choices = notes.filter((note) => !recent.includes(note));
    const weights = choices.map((note) =>
      1 / (1 + Math.abs(note - target) * 0.35 + Math.abs(note - previous) * 0.2));
    let draw = random() * weights.reduce((sum, weight) => sum + weight, 0);
    let chosen = choices.at(-1);
    for (let i = 0; i < choices.length; i++) {
      draw -= weights[i];
      if (draw < 0) {
        chosen = choices[i];
        break;
      }
    }
    previous = chosen;
    recent.push(chosen);
    if (recent.length > 3) recent.shift();
    const previousIntervalMs = Math.round(45000 - clamp(weather.windSpeed, 0, 60) * 250 +
      random() * 15000 - clamp(flights.airborne, 0, 20) * 500);
    const durationMs = Math.round((6000 + clamp(weather.relativeHumidity, 0, 100) * 90) * (0.6 + random() * 0.4));
    return {
      note: chosen,
      velocity: 48 + 4 * clamp(directionalCount, 0, 12),
      durationMs,
      intervalMs: durationMs + Math.round((previousIntervalMs - durationMs) / 2)
    };
  };
}
