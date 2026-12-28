import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from './config.js';
import { fetchObservation } from './weather.js';
import { fetchFlights } from './flights.js';
import { chooseScale, clockBpm, createVoice, initialVoiceOffset } from './music.js';
import { listPorts, openOutput } from './midi.js';
import { playClock } from './clock.js';

function argumentsFrom(argv) {
  const options = { once: false, port: null, list: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--once') options.once = true;
    else if (argv[i] === '--list-ports') options.list = true;
    else if (argv[i] === '--port' || argv[i] === '--port-index') {
      const option = argv[i];
      const value = argv[++i];
      if (options.port !== null) throw new Error('Choose only one --port or --port-index.');
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${option}.`);
      if (option === '--port-index') {
        if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
          throw new Error('--port-index must be a positive whole number from --list-ports.');
        }
        options.port = Number(value);
      } else {
        options.port = value;
      }
    }
    else throw new Error(`Unknown or incomplete argument: ${argv[i]}`);
  }
  return options;
}

function logObservation(weather, station, beatsPerNote, divider, scale) {
  const time = weather.timestamp === null ? 'unknown observation time' : new Date(weather.timestamp).toISOString();
  console.log(`${station} ${time}: ${weather.description}; ` +
    `${weather.temperature} C, wind ${weather.windSpeed} km/h, humidity ${weather.relativeHumidity.toFixed(1)}%`);
  console.log(`MIDI clock: ${clockBpm(weather.windSpeed, beatsPerNote, divider).toFixed(1)} BPM`);
  console.log(`Scale: ${scale}`);
  if (weather.timestamp !== null && Date.now() - weather.timestamp > 3 * 60 * 60 * 1000) {
    console.warn('Warning: observation is more than three hours old.');
  }
}

function logFlights(flights, airport) {
  console.log(`${airport} nearby aircraft at ${new Date(flights.timestamp).toISOString()}: ` +
    `${flights.airborne} airborne, ${flights.climbing} climbing, ${flights.descending} descending`);
  if (Date.now() - flights.timestamp > 30 * 60 * 1000) {
    console.warn('Warning: aircraft snapshot is more than 30 minutes old.');
  }
}

async function playVoice(output, channel, nextNote, getWeather, getScale, getFlights, signal, once, offset, firstEvent) {
  if (offset) await sleep(offset, undefined, { signal });
  do {
    const event = firstEvent ?? nextNote(getWeather(), getScale(), getFlights());
    firstEvent = undefined;
    console.log(`Channel ${channel}: note ${event.note}, velocity ${event.velocity}, duration ${event.durationMs} ms`);
    output.noteOn(channel, event.note, event.velocity);
    try {
      await sleep(event.durationMs, undefined, { signal });
    } finally {
      output.noteOff(channel, event.note);
    }
    if (!once) await sleep(event.intervalMs - event.durationMs, undefined, { signal });
  } while (!once && !signal.aborted);
}

async function main() {
  const options = argumentsFrom(process.argv.slice(2));
  if (options.list) {
    const ports = await listPorts();
    console.log(ports.length ? ports.map((port, index) => `${index + 1}: ${port}`).join('\n') : 'No MIDI output ports found.');
    return;
  }
  const config = await loadConfig();
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  let output;
  let refreshTask;
  let refreshFailure;
  let clockTask;
  let clockFailure;
  try {
    let [weather, flights] = await Promise.all([
      fetchObservation(config, controller.signal),
      fetchFlights(config, controller.signal)
    ]);
    let scale = chooseScale(config.scale);
    output = await openOutput(options.port);
    logObservation(weather, config.airportDetails.station, config.clockBeatsPerNote, config.clockDivider, scale);
    logFlights(flights, config.airport);
    clockTask = playClock(output, () => weather, config.clockBeatsPerNote, config.clockDivider, controller.signal).catch((error) => {
      if (controller.signal.aborted && error.name === 'AbortError') return;
      clockFailure = error;
      controller.abort();
    });
    if (!options.once) {
      refreshTask = (async () => {
        while (!controller.signal.aborted) {
          await sleep(config.pollMinutes * 60000, undefined, { signal: controller.signal });
          const [weatherResult, flightsResult] = await Promise.allSettled([
            fetchObservation(config, controller.signal),
            fetchFlights(config, controller.signal)
          ]);
          if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          if (weatherResult.status === 'fulfilled') {
            const latest = weatherResult.value;
            if (latest.timestamp === null || weather.timestamp === null || latest.timestamp >= weather.timestamp) weather = latest;
            else console.warn('NWS returned an older observation; keeping the previous reading.');
            scale = chooseScale(config.scale, scale);
          } else {
            console.error(`Weather refresh failed; continuing with last observation: ${weatherResult.reason.message}`);
          }
          if (flightsResult.status === 'fulfilled') {
            if (flightsResult.value.timestamp >= flights.timestamp) flights = flightsResult.value;
            else console.warn('adsb.lol returned an older snapshot; keeping the previous aircraft data.');
          } else {
            console.error(`Aircraft refresh failed; continuing with last snapshot: ${flightsResult.reason.message}`);
          }
          logObservation(weather, config.airportDetails.station, config.clockBeatsPerNote, config.clockDivider, scale);
          logFlights(flights, config.airport);
        }
      })().catch((error) => {
        if (controller.signal.aborted && error.name === 'AbortError') return;
        refreshFailure = error;
        controller.abort();
      });
    }
    const generators = config.channels.map((_, i) => createVoice(config, i % 2));
    const firstEvent = generators[0](weather, scale, flights);
    const voices = config.channels.map((channel, i) =>
      playVoice(output, channel, generators[i], () => weather, () => scale, () => flights, controller.signal, options.once,
        i === 0 ? 0 : initialVoiceOffset(weather.windSpeed, config.clockBeatsPerNote, config.clockDivider,
          firstEvent.durationMs, options.once ? () => 0 : Math.random), i === 0 ? firstEvent : undefined)
        .catch((error) => {
          controller.abort();
          throw error;
        }));
    const results = await Promise.allSettled(voices);
    controller.abort();
    await clockTask;
    const failure = results.find((result) => result.status === 'rejected' && result.reason.name !== 'AbortError');
    if (failure) throw failure.reason;
    if (refreshFailure) throw refreshFailure;
    if (clockFailure) throw clockFailure;
  } finally {
    controller.abort();
    if (refreshTask) await refreshTask;
    if (clockTask) await clockTask;
    if (output) await output.close();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}

main().catch((error) => {
  if (error.name !== 'AbortError') {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
});
