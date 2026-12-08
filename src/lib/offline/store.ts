import { createStore, del, get, set, type UseStore } from "idb-keyval";
import type { Bbox } from "@/lib/geo";
import type { PlaceFilters } from "@/lib/places/filters";
import type { PlaceDetail, PlacePin } from "@/lib/places/schema";

/**
 * Offline copies of place data (SPEC 10): the last 3 map areas that were loaded and
 * the place cards that were opened. Stored in IndexedDB on this device only.
 */
const MAX_AREAS = 3;
const MAX_DETAILS = 100;

let store: UseStore | null = null;
function db(): UseStore | null {
  if (typeof indexedDB === "undefined") return null;
  store ??= createStore("em-itabira-offline", "data");
  return store;
}

async function safe<T>(
  fn: (s: UseStore) => Promise<T>,
  fallback: T,
): Promise<T> {
  const s = db();
  if (!s) return fallback;
  try {
    return await fn(s);
  } catch {
    return fallback; // storage blocked or full: the app keeps working online
  }
}

export interface SavedArea {
  bbox: Bbox;
  filtersKey: string;
  pins: PlacePin[];
  savedAt: number;
}

export const filtersKey = (filters: PlaceFilters) =>
  JSON.stringify({
    ...filters,
    categories: [...filters.categories].sort(),
  });

export async function saveArea(
  bbox: Bbox,
  filters: PlaceFilters,
  pins: PlacePin[],
) {
  await safe(async (s) => {
    const areas = (await get<SavedArea[]>("areas", s)) ?? [];
    const key = filtersKey(filters);
    const same = (a: SavedArea) =>
      a.filtersKey === key && JSON.stringify(a.bbox) === JSON.stringify(bbox);
    const next = [
      { bbox, filtersKey: key, pins, savedAt: Date.now() },
      ...areas.filter((a) => !same(a)),
    ];
    await set("areas", next.slice(0, MAX_AREAS), s);
  }, undefined);
}

export const loadAreas = () =>
  safe((s) => get<SavedArea[]>("areas", s).then((a) => a ?? []), []);

const inside = (p: PlacePin, b: Bbox) =>
  p.lng >= b.minLng &&
  p.lng <= b.maxLng &&
  p.lat >= b.minLat &&
  p.lat <= b.maxLat;

/** Filters the RPC applies on the server, re-applied to saved pins (offline only). */
export function matchesFilters(pin: PlacePin, filters: PlaceFilters): boolean {
  if (pin.status === "hidden") return false;
  if (!filters.includeClosed && pin.status === "closed") return false;
  if (filters.verifiedOnly && pin.status !== "verified") return false;
  if (
    filters.categories.length > 0 &&
    !filters.categories.includes(pin.category)
  )
    return false;
  if (filters.openNow && pin.is_open !== true) return false;
  return true;
}

/** Saved pins inside `bbox`, from every saved area (newest copy of each place wins). */
export function pinsFromAreas(
  areas: SavedArea[],
  bbox: Bbox,
  filters: PlaceFilters,
) {
  const byId = new Map<string, PlacePin>();
  for (const area of [...areas].sort((a, b) => a.savedAt - b.savedAt)) {
    for (const pin of area.pins) byId.set(pin.id, pin);
  }
  const pins = [...byId.values()].filter(
    (p) => inside(p, bbox) && matchesFilters(p, filters),
  );
  const savedAt =
    areas.length > 0 ? Math.max(...areas.map((a) => a.savedAt)) : null;
  return { pins, savedAt };
}

export async function saveDetail(detail: PlaceDetail) {
  await safe(async (s) => {
    await set(`place:${detail.id}`, { detail, savedAt: Date.now() }, s);
    const index = ((await get<string[]>("place-index", s)) ?? []).filter(
      (id) => id !== detail.id,
    );
    index.unshift(detail.id);
    for (const old of index.slice(MAX_DETAILS)) await del(`place:${old}`, s);
    await set("place-index", index.slice(0, MAX_DETAILS), s);
  }, undefined);
}

export const loadDetail = (id: string) =>
  safe(
    (s) => get<{ detail: PlaceDetail; savedAt: number }>(`place:${id}`, s),
    undefined,
  );

// ---------------------------------------------------------------------------
// "Showing saved data" state, read by the offline banner
// ---------------------------------------------------------------------------
let usingSavedSince: number | null = null;
const listeners = new Set<() => void>();

export function reportSavedData(savedAt: number | null) {
  if (usingSavedSince === savedAt) return;
  usingSavedSince = savedAt;
  listeners.forEach((l) => l());
}

export const savedDataStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => usingSavedSince,
};

/** supabase-js reports a lost connection as a fetch error message. */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return true;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error
        ? String((error as { message: unknown }).message)
        : "";
  return /Failed to fetch|NetworkError|Load failed|network/i.test(message);
}
