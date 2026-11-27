import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

const cache = new Map();
const CACHE_MS = 24 * 60 * 60 * 1000;

async function cached(key, load) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  cache.set(key, { value, expires: Date.now() + CACHE_MS });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return value;
}

const unavailable = () => new HttpError(502, 'Maps service is unavailable. Please try again.');

async function getJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });
    if (response.ok) return await response.json();
  } catch (error) {
    logger.warn({ err: error.message }, 'Maps request failed');
    throw unavailable();
  }
  logger.warn({ status: response.status }, 'Maps provider rejected request');
  throw unavailable();
}

// OpenStreetMap allows at most 1 request per second for the whole application.
let queue = Promise.resolve();
let waiting = 0;

function nominatim(path, params) {
  if (waiting >= 5) throw new HttpError(429, 'Address search is busy. Try again in a few seconds.');
  waiting += 1;
  const url = new URL(path, config.NOMINATIM_BASE_URL);
  url.search = new URLSearchParams({ ...params, format: 'jsonv2' });
  const result = queue.then(() =>
    getJson(url, { headers: { 'User-Agent': config.NOMINATIM_USER_AGENT } }),
  );
  queue = result
    .catch(() => {})
    .then(() => new Promise((resolve) => setTimeout(resolve, 1100)))
    .finally(() => (waiting -= 1));
  return result;
}

const fromOsm = (r) => ({ address: r.display_name, lat: Number(r.lat), lng: Number(r.lon) });

async function googleGeocode(params) {
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.search = new URLSearchParams({ ...params, key: config.GOOGLE_MAPS_API_KEY });
  const body = await getJson(url);
  if (!['OK', 'ZERO_RESULTS'].includes(body.status)) {
    logger.warn({ status: body.status, message: body.error_message }, 'Google geocoding error');
    throw unavailable();
  }
  return body.results.slice(0, 5).map((r) => ({
    address: r.formatted_address,
    lat: r.geometry.location.lat,
    lng: r.geometry.location.lng,
    placeId: r.place_id,
  }));
}

export const provider = () => (config.GOOGLE_MAPS_API_KEY ? 'google' : 'openstreetmap');

export function searchAddress(query) {
  return cached(`search:${query.toLowerCase()}`, async () => {
    if (config.GOOGLE_MAPS_API_KEY) {
      return googleGeocode({ address: query, components: `country:${config.MAPS_COUNTRY}` });
    }
    const results = await nominatim('/search', {
      q: query,
      countrycodes: config.MAPS_COUNTRY,
      limit: '5',
    });
    return results.map(fromOsm);
  });
}

export function reverseGeocode(lat, lng) {
  return cached(`reverse:${lat.toFixed(5)},${lng.toFixed(5)}`, async () => {
    if (config.GOOGLE_MAPS_API_KEY) {
      return (await googleGeocode({ latlng: `${lat},${lng}` }))[0] ?? null;
    }
    const result = await nominatim('/reverse', { lat, lon: lng });
    return result.error ? null : fromOsm(result);
  });
}

function requireGoogle() {
  if (!config.GOOGLE_MAPS_API_KEY) {
    throw new HttpError(501, 'Autocomplete needs GOOGLE_MAPS_API_KEY. Use /api/maps/search instead.');
  }
}

export async function autocomplete(input, sessionToken) {
  requireGoogle();
  const body = await getJson('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': config.GOOGLE_MAPS_API_KEY,
    },
    body: JSON.stringify({ input, sessionToken, includedRegionCodes: [config.MAPS_COUNTRY] }),
  });
  return (body.suggestions ?? [])
    .filter((s) => s.placePrediction)
    .map((s) => ({
      placeId: s.placePrediction.placeId,
      description: s.placePrediction.text.text,
    }));
}

export async function placeDetails(placeId, sessionToken) {
  requireGoogle();
  const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
  if (sessionToken) url.searchParams.set('sessionToken', sessionToken);
  const place = await getJson(url, {
    headers: {
      'X-Goog-Api-Key': config.GOOGLE_MAPS_API_KEY,
      'X-Goog-FieldMask': 'id,formattedAddress,location',
    },
  });
  return {
    placeId: place.id,
    address: place.formattedAddress,
    lat: place.location.latitude,
    lng: place.location.longitude,
  };
}
