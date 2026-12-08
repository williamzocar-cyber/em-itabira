import { z } from "zod";
import { roundBbox, type Bbox, type LngLat } from "@/lib/geo";
import {
  isNetworkError,
  loadAreas,
  loadDetail,
  pinsFromAreas,
  reportSavedData,
  saveArea,
  saveDetail,
} from "@/lib/offline/store";
import { getSupabase } from "@/lib/supabase/client";
import { toRpcFilters, type PlaceFilters } from "./filters";
import {
  placeDetailSchema,
  placePinSchema,
  type PlaceDetail,
  type PlacePin,
} from "./schema";

const inBrowser = () => typeof window !== "undefined";

/**
 * Map/list data. Online: from Supabase, and a copy is kept on the device.
 * Offline (or network error): saved places of the last 3 areas (SPEC 10).
 */
export async function fetchPlacesInBbox(
  bbox: Bbox,
  filters: PlaceFilters,
): Promise<PlacePin[]> {
  const rounded = roundBbox(bbox);
  const { categories, filters: rpcFilters } = toRpcFilters(filters);
  try {
    const { data, error } = await getSupabase().rpc("places_in_bbox", {
      min_lng: rounded.minLng,
      min_lat: rounded.minLat,
      max_lng: rounded.maxLng,
      max_lat: rounded.maxLat,
      categories,
      filters: rpcFilters,
    });
    if (error) throw error;
    const pins = z.array(placePinSchema).parse(data);
    if (inBrowser()) {
      reportSavedData(null);
      void saveArea(rounded, filters, pins);
    }
    return pins;
  } catch (error) {
    if (!inBrowser() || !isNetworkError(error)) throw error;
    const { pins, savedAt } = pinsFromAreas(
      await loadAreas(),
      rounded,
      filters,
    );
    reportSavedData(savedAt ?? Date.now());
    return pins;
  }
}

/** A nearby_places row: a light pin plus its distance to the origin. */
export const nearbyPlaceSchema = placePinSchema.extend({
  distance_m: z.number(),
});
export type NearbyPlace = z.infer<typeof nearbyPlaceSchema>;

/**
 * Nearest places to a point (RPC nearby_places, default 5 km). Used by the
 * landing page's "near you" section; the map screen keeps using the bbox RPC.
 */
export async function fetchNearbyPlaces(
  point: LngLat,
  radiusM = 5000,
  limit = 12,
): Promise<NearbyPlace[]> {
  const { data, error } = await getSupabase().rpc("nearby_places", {
    lat: point.lat,
    lng: point.lng,
    radius_m: radiusM,
    result_limit: limit,
    categories: null,
    filters: {},
  });
  if (error) throw error;
  return z.array(nearbyPlaceSchema).parse(data);
}

/** Place card data, with the same offline fallback (cards opened before). */
export async function fetchPlaceDetail(
  id: string,
): Promise<PlaceDetail | null> {
  try {
    const { data, error } = await getSupabase().rpc("place_detail", {
      place_id: id,
    });
    if (error) throw error;
    const detail = data === null ? null : placeDetailSchema.parse(data);
    if (detail && inBrowser()) void saveDetail(detail);
    return detail;
  } catch (error) {
    if (!inBrowser() || !isNetworkError(error)) throw error;
    const saved = await loadDetail(id);
    if (!saved) throw new OfflineUnavailableError();
    reportSavedData(saved.savedAt);
    return saved.detail;
  }
}

/** Offline and this place was never opened on this device. */
export class OfflineUnavailableError extends Error {
  constructor() {
    super("offline_unavailable");
  }
}

/** "{uuid}-{slug}" → uuid (SPEC 8.1). */
export function parsePlaceParam(param: string): string | null {
  const match =
    /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-|$)/i.exec(
      param,
    );
  return match ? match[1].toLowerCase() : null;
}

export function placePath(place: { id: string; slug: string }): string {
  return `/place/${place.id}-${place.slug}`;
}

/**
 * Matches "/{locale}/place/{id}-{slug}" and "/{locale}/place/{id}/edit" for the
 * 404 fallback (SPEC 2.1): pages of places added after the last build.
 */
export function matchPlacePathname(
  pathname: string,
  locales: readonly string[],
): { locale: string; id: string; view: "detail" | "edit" } | null {
  const match =
    /^\/([a-z]{2}(?:-[A-Z]{2})?)\/place\/([^/]+?)(\/edit)?\/?$/.exec(pathname);
  if (!match || !locales.includes(match[1])) return null;
  const id = parsePlaceParam(decodeURIComponent(match[2]));
  return id
    ? { locale: match[1], id, view: match[3] ? "edit" : "detail" }
    : null;
}
