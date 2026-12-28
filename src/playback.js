import { createPhrase, PHRASE_BEATS, TICKS_PER_BEAT } from './music.js';

export function createPlayback(output, config, getWeather, getScale, getFlights, once, onComplete, random = Math.random) {
  const active = new Map();
  const phraseTicks = PHRASE_BEATS * TICKS_PER_BEAT;
  let tick = 0;
  let events = [];

  return {
    tick() {
      const position = tick % phraseTicks;
      if (position === 0 && (!once || tick === 0)) {
        events = createPhrase(config, getWeather(), getScale(), getFlights(), random);
        if (once) {
          events = config.channels.map((channel, index) => {
            const event = events.find((candidate) => candidate.channel === channel);
            const start = index === 0 ? 0 : TICKS_PER_BEAT;
            return { ...event, tick: start, offTick: start + TICKS_PER_BEAT - 1 };
          });
        }
      }
      for (const [channel, event] of active) {
        if (event.offTick === position) {
          output.noteOff(channel, event.note);
          active.delete(channel);
        }
      }
      for (const event of events) {
        if (event.tick === position) {
          console.log(`Channel ${event.channel}: note ${event.note}, velocity ${event.velocity}`);
          output.noteOn(event.channel, event.note, event.velocity);
          active.set(event.channel, event);
        }
      }
      tick++;
      if (once && tick === 2 * TICKS_PER_BEAT) onComplete();
    },
    stop() {
      for (const [channel, event] of active) output.noteOff(channel, event.note);
      active.clear();
    }
  };
}
