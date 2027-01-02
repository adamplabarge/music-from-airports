import { createPhrase, PHRASE_BEATS, TICKS_PER_BEAT } from './music.js';

export function createPlayback(output, config, getWeather, getScale, getFlights, once, onComplete, random = Math.random,
  timers = { setTimeout, clearTimeout }) {
  const active = new Map();
  const delayed = new Map();
  const phraseTicks = PHRASE_BEATS * TICKS_PER_BEAT;
  let tick = 0;
  let events = [];
  let delayedFailure;

  function start(event) {
    console.log(`Channel ${event.channel}: note ${event.note}, velocity ${event.velocity}`);
    output.noteOn(event.channel, event.note, event.velocity);
    active.set(event.channel, event);
  }

  return {
    tick() {
      if (delayedFailure) throw delayedFailure;
      const position = tick % phraseTicks;
      if (position === 0 && (!once || tick === 0)) {
        events = createPhrase(config, getWeather(), getScale(), getFlights(), random, tick / TICKS_PER_BEAT);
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
        if (event.tick !== position) continue;
        if (!event.delayMs) {
          start(event);
          continue;
        }
        delayed.set(event.channel, timers.setTimeout(() => {
          delayed.delete(event.channel);
          try {
            start(event);
          } catch (error) {
            // Surface on the next clock tick so normal shutdown still runs.
            delayedFailure = error;
          }
        }, event.delayMs));
      }
      tick++;
      if (once && tick === 2 * TICKS_PER_BEAT) onComplete();
    },
    stop() {
      for (const timer of delayed.values()) timers.clearTimeout(timer);
      delayed.clear();
      for (const [channel, event] of active) output.noteOff(channel, event.note);
      active.clear();
    }
  };
}
