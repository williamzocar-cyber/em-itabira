import { z } from "zod";
import { slugify } from "@/lib/seo";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { PLACE_CATEGORIES, PLACE_STATUSES } from "./schema";

export const cityPageSchema = z.object({
  city: z.string(),
  country_code: z.string().nullable(),
  place_count: z.number().int(),
  updated_at: z.string(),
});
export type CityPage = z.infer<typeof cityPageSchema> & { slug: string };

export const cityPlaceSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  category: z.enum(PLACE_CATEGORIES),
  lng: z.number(),
  lat: z.number(),
  status: z.enum(PLACE_STATUSES),
  address: z.string().nullable(),
});
export type CityPlace = z.infer<typeof cityPlaceSchema>;

/** The pilot city always has a page, even before any data exists (SPEC 1.4). */
export const PILOT_CITY: CityPage = {
  city: "Itabira",
  slug: "itabira",
  country_code: "BR",
  place_count: 0,
  updated_at: "2026-12-08T00:00:00Z",
};

/**
 * Cities with at least one open place, for static city pages and the sitemap.
 * Returns only the pilot city when Supabase is not configured or unreachable,
 * so the build never fails because of data.
 */
export async function fetchCityPages(): Promise<CityPage[]> {
  let rows: z.infer<typeof cityPageSchema>[] = [];
  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await getSupabase().rpc("city_pages");
      if (error) throw error;
      rows = z.array(cityPageSchema).parse(data);
    } catch (error) {
      console.warn("[build] could not load city pages:", error);
    }
  }
  const pages = new Map<string, CityPage>();
  for (const row of rows) {
    const slug = slugify(row.city);
    // Two spellings with the same slug (rare): keep the bigger one.
    if (slug && !pages.has(slug)) pages.set(slug, { ...row, slug });
  }
  if (!pages.has(PILOT_CITY.slug)) pages.set(PILOT_CITY.slug, PILOT_CITY);
  return [...pages.values()];
}

/** Open places of one city, grouped later by category on the page. */
export async function fetchCityPlaces(city: string): Promise<CityPlace[]> {
  const { data, error } = await getSupabase().rpc("city_places", {
    city_name: city,
  });
  if (error) throw error;
  return z.array(cityPlaceSchema).parse(data);
}

export function groupByCategory(places: readonly CityPlace[]) {
  return PLACE_CATEGORIES.map((category) => ({
    category,
    places: places.filter((p) => p.category === category),
  })).filter((group) => group.places.length > 0);
}

const builtCitySchema = z.object({ slug: z.string(), city: z.string() });

/** City pages of the current build (/city-pages.json), for links from place pages. */
export async function fetchBuiltCities() {
  const response = await fetch("/city-pages.json");
  if (!response.ok) return [];
  return z.array(builtCitySchema).parse(await response.json());
}
