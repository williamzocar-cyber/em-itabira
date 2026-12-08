import { PLACE_CATEGORIES, type PlaceCategory } from "./schema";

/** Map/list filters (SPEC 8.3). */
export interface PlaceFilters {
  categories: PlaceCategory[];
  openNow: boolean;
  verifiedOnly: boolean;
  includeClosed: boolean;
}

export const DEFAULT_FILTERS: PlaceFilters = {
  categories: [],
  openNow: false,
  verifiedOnly: false,
  includeClosed: false,
};

// Short URL keys keep shared links readable: ?cat=restaurante,padaria&open=1
const KEYS = {
  categories: "cat",
  openNow: "open",
  verifiedOnly: "verified",
  includeClosed: "closed",
} as const;

const isCategory = (value: string): value is PlaceCategory =>
  (PLACE_CATEGORIES as readonly string[]).includes(value);

export function parseFilters(params: URLSearchParams): PlaceFilters {
  const categories = (params.get(KEYS.categories) ?? "")
    .split(",")
    .filter(isCategory);
  return {
    categories: [...new Set(categories)],
    openNow: params.get(KEYS.openNow) === "1",
    verifiedOnly: params.get(KEYS.verifiedOnly) === "1",
    includeClosed: params.get(KEYS.includeClosed) === "1",
  };
}

/** Writes filters into params, leaving unrelated params (e.g. a selected place) untouched. */
export function writeFilters(
  filters: PlaceFilters,
  params: URLSearchParams = new URLSearchParams(),
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of Object.values(KEYS)) next.delete(key);
  if (filters.categories.length > 0)
    next.set(KEYS.categories, filters.categories.join(","));
  if (filters.openNow) next.set(KEYS.openNow, "1");
  if (filters.verifiedOnly) next.set(KEYS.verifiedOnly, "1");
  if (filters.includeClosed) next.set(KEYS.includeClosed, "1");
  return next;
}

export function hasFilterParams(params: URLSearchParams): boolean {
  return Object.values(KEYS).some((key) => params.has(key));
}

export function countActiveFilters(filters: PlaceFilters): number {
  return (
    filters.categories.length +
    Number(filters.openNow) +
    Number(filters.verifiedOnly) +
    Number(filters.includeClosed)
  );
}

/** Shape expected by the places_in_bbox / nearby_places RPCs. */
export function toRpcFilters(filters: PlaceFilters) {
  return {
    categories: filters.categories.length > 0 ? filters.categories : null,
    filters: {
      ...(filters.openNow && { open_now: true }),
      ...(filters.verifiedOnly && { verified_only: true }),
      ...(filters.includeClosed && { include_closed: true }),
    },
  };
}
