export interface LngLat {
  lng: number;
  lat: number;
}

export interface Bbox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

/** Itabira-MG, city centre (Centro). Default map centre. */
export const ITABIRA: LngLat = { lat: -19.6239, lng: -43.2312 };
export const DEFAULT_ZOOM = 13;

const EARTH_RADIUS_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle ("as the crow flies") distance in metres. */
export function distanceMeters(a: LngLat, b: LngLat): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/**
 * Rounds a bbox outward to 3 decimals (~100 m) before it is sent to the server,
 * so request logs never hold a precise position (SPEC 5.2). Also improves caching.
 */
export function roundBbox(bbox: Bbox): Bbox {
  const down = (v: number) => Math.floor(v * 1000) / 1000;
  const up = (v: number) => Math.ceil(v * 1000) / 1000;
  return {
    minLng: down(bbox.minLng),
    minLat: down(bbox.minLat),
    maxLng: up(bbox.maxLng),
    maxLat: up(bbox.maxLat),
  };
}

/** Distance split into a value and unit so the UI can format it with Intl. */
export function distanceParts(meters: number): {
  value: number;
  unit: "meter" | "kilometer";
} {
  if (meters < 1000)
    return { value: Math.max(10, Math.round(meters / 10) * 10), unit: "meter" };
  return {
    value: Math.round(meters / 100) / 10,
    unit: "kilometer",
  };
}
