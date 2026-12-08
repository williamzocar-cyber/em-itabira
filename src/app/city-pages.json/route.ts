import { fetchCityPages } from "@/lib/places/cities";

// Static export: the list of city pages that exist in this build. Place pages
// render in the browser and use it to link to their city only when that page exists.
export const dynamic = "force-static";

export async function GET() {
  const cities = await fetchCityPages();
  return Response.json(cities.map(({ slug, city }) => ({ slug, city })));
}
