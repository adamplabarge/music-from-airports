import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchFlights, parseFlights } from '../src/flights.js';

test('counts recent airborne aircraft and classifies vertical rates', () => {
  const aircraft = { lat: 45, lon: -122, alt_baro: 1000, seen_pos: 5 };
  const result = parseFlights({
    now: 1700000000000,
    ac: [
      { ...aircraft, baro_rate: 500 },
      { ...aircraft, baro_rate: -500 },
      { ...aircraft, baro_rate: 499 },
      { ...aircraft },
      { ...aircraft, alt_baro: 'ground' },
      { ...aircraft, seen_pos: 61 },
      { ...aircraft, seen_pos: -1 },
      { ...aircraft, lat: null },
      null
    ]
  });
  assert.deepEqual(result, { timestamp: 1700000000000, airborne: 4, climbing: 1, descending: 1 });
  assert.equal(parseFlights({ now: 1700000000000, ac: [] }).airborne, 0);
  for (const data of [null, {}, { now: 1 }, { now: 0, ac: [] }, { now: '1', ac: [] }, { now: 1e100, ac: [] }]) {
    assert.throws(() => parseFlights(data), /aircraft array or timestamp/);
  }
});

test('fetches the airport coordinates and reports HTTP errors', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const config = { airportDetails: { latitude: 45.5898, longitude: -122.5951 } };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.adsb.lol/v2/point/45.5898/-122.5951/25');
    assert.ok(options.signal instanceof AbortSignal);
    return { ok: true, json: async () => ({ now: 1700000000000, ac: [] }) };
  };
  assert.equal((await fetchFlights(config, new AbortController().signal)).airborne, 0);
  globalThis.fetch = async () => ({ ok: false, status: 429 });
  await assert.rejects(fetchFlights(config, new AbortController().signal), /HTTP 429/);
});
