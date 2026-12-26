export function parseFlights(data) {
  if (!Array.isArray(data?.ac) || !Number.isFinite(data.now) || data.now <= 0 ||
      !Number.isFinite(new Date(data.now).getTime())) {
    throw new Error('Aircraft response is missing its aircraft array or timestamp');
  }
  let airborne = 0;
  let climbing = 0;
  let descending = 0;
  for (const aircraft of data.ac) {
    if (!aircraft || !Number.isFinite(aircraft.alt_baro) ||
        !Number.isFinite(aircraft.lat) || !Number.isFinite(aircraft.lon) ||
        !Number.isFinite(aircraft.seen_pos) || aircraft.seen_pos < 0 || aircraft.seen_pos > 60) continue;
    airborne++;
    if (Number.isFinite(aircraft.baro_rate)) {
      if (aircraft.baro_rate >= 500) climbing++;
      else if (aircraft.baro_rate <= -500) descending++;
    }
  }
  return { timestamp: data.now, airborne, climbing, descending };
}

export async function fetchFlights(config, signal) {
  const { latitude, longitude } = config.airportDetails;
  const response = await fetch(`https://api.adsb.lol/v2/point/${latitude}/${longitude}/25`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  });
  if (!response.ok) throw new Error(`adsb.lol returned HTTP ${response.status}`);
  return parseFlights(await response.json());
}
