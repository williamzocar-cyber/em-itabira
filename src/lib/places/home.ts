import { ITABIRA } from "@/lib/geo";
import { fetchPlacesInBbox } from "./api";
import { DEFAULT_FILTERS } from "./filters";
import { PLACE_CATEGORIES, type PlaceCategory, type PlacePin } from "./schema";

/**
 * The whole municipality of Itabira-MG (urban centre, Ipoema and the rural
 * districts), so the landing page counts every place in the database, not
 * only the ones inside the first map view.
 */
export const ITABIRA_BBOX = {
  minLng: -43.4969,
  minLat: -19.7035,
  maxLng: -43.2057,
  maxLat: -19.5096,
};

/** Fallbacks while the live counts are loading: the verified totals. */
export const VERIFIED_PLACE_TOTAL = 108;
export const VERIFIED_CATEGORY_TOTAL = PLACE_CATEGORIES.length;

/** A landing-page group: one tile that opens the map filtered by its categories. */
export interface CategoryGroup {
  /** Key for the Home.* group label. */
  key: string;
  categories: PlaceCategory[];
}

export const CATEGORY_GROUPS: CategoryGroup[] = [
  { key: "groupFood", categories: ["restaurante", "lanchonete"] },
  { key: "groupMarket", categories: ["mercado_supermercado", "padaria"] },
  { key: "groupHealth", categories: ["farmacia", "clinica_saude"] },
  { key: "groupHotel", categories: ["hotel_pousada"] },
  { key: "groupCar", categories: ["oficina_mecanica"] },
  { key: "groupBank", categories: ["banco"] },
  { key: "groupShops", categories: ["loja_geral", "loja_roupas"] },
  { key: "groupCare", categories: ["salao_beleza", "academia", "pet"] },
];

/** Every place in the database (limit 500 in the RPC is far above today's total). */
export async function fetchAllPins(): Promise<PlacePin[]> {
  return fetchPlacesInBbox(ITABIRA_BBOX, DEFAULT_FILTERS);
}

export function countByCategory(
  pins: PlacePin[],
): Record<PlaceCategory, number> {
  const counts = Object.fromEntries(
    PLACE_CATEGORIES.map((c) => [c, 0]),
  ) as Record<PlaceCategory, number>;
  for (const pin of pins) counts[pin.category] += 1;
  return counts;
}

export function groupCount(
  group: CategoryGroup,
  counts: Record<PlaceCategory, number>,
): number {
  return group.categories.reduce((sum, c) => sum + counts[c], 0);
}

/** Categories with no places yet, in PLACE_CATEGORIES order. */
export function emptyCategories(
  counts: Record<PlaceCategory, number>,
): PlaceCategory[] {
  return PLACE_CATEGORIES.filter((c) => counts[c] === 0);
}

/** Default centre for "nearby" when the visitor has not shared a location. */
export const NEARBY_FALLBACK = ITABIRA;
