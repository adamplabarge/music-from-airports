const measurements = {
  temperature: { unit: 'wmoUnit:degC', fallback: 12 },
  windSpeed: { unit: 'wmoUnit:km_h-1', fallback: 1 },
  relativeHumidity: { unit: 'wmoUnit:percent', fallback: 50 }
};

export function parseObservation(data, station = 'unknown station') {
  const properties = data?.properties;
  const parsedTimestamp = Date.parse(properties?.timestamp);
  const timestamp = Number.isFinite(parsedTimestamp) ? parsedTimestamp : null;
  if (timestamp === null) console.warn(`Warning: ${station} observation has no valid timestamp.`);

  const values = {};
  for (const [name, { unit, fallback }] of Object.entries(measurements)) {
    const measurement = properties?.[name];
    if (measurement?.unitCode !== unit || !Number.isFinite(measurement.value)) {
      console.warn(`Warning: ${station} observation has missing or invalid ${name} in ${unit}; using ${fallback}.`);
      values[name] = fallback;
    } else {
      values[name] = measurement.value;
    }
  }
  return { ...values, timestamp, description: properties?.textDescription || 'Unknown conditions' };
}

export async function fetchObservation(config, signal) {
  const response = await fetch(`https://api.weather.gov/stations/${config.airportDetails.station}/observations/latest`, {
    headers: { 'User-Agent': config.userAgent, Accept: 'application/geo+json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  });
  if (!response.ok) throw new Error(`NWS returned HTTP ${response.status}`);
  return parseObservation(await response.json(), config.airportDetails.station);
}
