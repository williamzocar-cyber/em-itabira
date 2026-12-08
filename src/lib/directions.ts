import type { LngLat } from "./geo";

export type MapsPlatform = "apple" | "google" | "osm";

/** Picks the native maps app for the device (SPEC 8.4). */
export function detectMapsPlatform(userAgent: string): MapsPlatform {
  if (/iPhone|iPad|iPod|Macintosh/i.test(userAgent)) return "apple";
  if (/Android/i.test(userAgent)) return "google";
  return "osm";
}

/**
 * Deep link to turn-by-turn directions. Only the destination is sent:
 * the external app works out the user's position itself.
 */
export function directionsUrl(
  destination: LngLat,
  platform: MapsPlatform,
  label?: string,
): string {
  const { lat, lng } = destination;
  switch (platform) {
    case "apple": {
      const params = new URLSearchParams({ daddr: `${lat},${lng}` });
      if (label) params.set("q", label);
      return `https://maps.apple.com/?${params}`;
    }
    case "google":
      return `https://www.google.com/maps/dir/?${new URLSearchParams({
        api: "1",
        destination: `${lat},${lng}`,
      })}`;
    case "osm":
      return `https://www.openstreetmap.org/directions?route=%3B${lat}%2C${lng}#map=17/${lat}/${lng}`;
  }
}
