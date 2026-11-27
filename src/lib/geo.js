const EARTH_KM = 6371;
// Roads are longer than straight lines; this approximates the difference.
const ROAD_FACTOR = 1.3;
// Rough urban rider speed, used only for ETA estimates.
const AVG_SPEED_KMH = 22;

const rad = (deg) => (deg * Math.PI) / 180;

export function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

export const roadDistanceKm = (a, b) => Math.round(haversineKm(a, b) * ROAD_FACTOR * 100) / 100;
export const etaMinutes = (km) => Math.max(1, Math.ceil((km / AVG_SPEED_KMH) * 60));
