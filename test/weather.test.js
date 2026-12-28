import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchObservation, parseObservation } from '../src/weather.js';

const observation = () => ({
  properties: {
    timestamp: '2026-01-01T00:00:00Z',
    textDescription: 'Cloudy',
    temperature: { unitCode: 'wmoUnit:degC', value: 0 },
    windSpeed: { unitCode: 'wmoUnit:km_h-1', value: 0 },
    relativeHumidity: { unitCode: 'wmoUnit:percent', value: 80 }
  }
});

test('accepts zero values and parses the NWS observation', () => {
  const result = parseObservation(observation());
  assert.equal(result.temperature, 0);
  assert.equal(result.windSpeed, 0);
  assert.equal(result.timestamp, Date.parse('2026-01-01T00:00:00Z'));
});

test('defaults missing or invalid measurements while retaining valid values', (t) => {
  const warnings = [];
  t.mock.method(console, 'warn', (message) => warnings.push(message));
  const missing = observation();
  missing.properties.temperature.value = null;
  missing.properties.windSpeed.unitCode = 'wmoUnit:m_s-1';
  delete missing.properties.relativeHumidity;
  assert.deepEqual(parseObservation(missing, 'KSFO'), {
    temperature: 12, windSpeed: 1, relativeHumidity: 50,
    timestamp: Date.parse('2026-01-01T00:00:00Z'), description: 'Cloudy'
  });
  assert.equal(warnings.length, 3);
  for (const name of ['temperature', 'windSpeed', 'relativeHumidity']) {
    assert.ok(warnings.some((warning) => warning.includes('KSFO') && warning.includes(name)));
  }
});

test('handles absent observations and reports an unknown timestamp', (t) => {
  const warnings = [];
  t.mock.method(console, 'warn', (message) => warnings.push(message));
  assert.deepEqual(parseObservation(null), {
    temperature: 12, windSpeed: 1, relativeHumidity: 50,
    timestamp: null, description: 'Unknown conditions'
  });
  assert.ok(warnings.some((warning) => warning.includes('timestamp')));
  const invalidDate = observation();
  invalidDate.properties.timestamp = 'not a timestamp';
  assert.equal(parseObservation(invalidDate).timestamp, null);
});

test('fetches weather from the selected airport station', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.weather.gov/stations/KSFO/observations/latest');
    assert.equal(options.headers['User-Agent'], 'test-app');
    return { ok: true, json: async () => observation() };
  };
  const result = await fetchObservation({
    airportDetails: { station: 'KSFO' }, userAgent: 'test-app'
  }, new AbortController().signal);
  assert.equal(result.temperature, 0);
});
