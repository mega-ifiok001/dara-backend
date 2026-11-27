import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { etaMinutes, roadDistanceKm } from '../lib/geo.js';

export const storeLocation = () => ({ lat: config.STORE_LAT, lng: config.STORE_LNG });

export function deliveryQuote(destination) {
  const distanceKm = roadDistanceKm(storeLocation(), destination);
  if (distanceKm > config.DELIVERY_MAX_KM) {
    throw new HttpError(
      422,
      `Address is outside our delivery area (${distanceKm} km, maximum ${config.DELIVERY_MAX_KM} km)`,
    );
  }
  // Rounded up to the nearest N50.
  const fee =
    Math.ceil((config.DELIVERY_BASE_FEE + distanceKm * config.DELIVERY_FEE_PER_KM) / 50) * 50;
  return { distanceKm, deliveryFeeKobo: fee * 100, estimatedTravelMinutes: etaMinutes(distanceKm) };
}
