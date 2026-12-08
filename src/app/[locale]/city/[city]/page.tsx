import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CityPlaces } from "@/components/city/city-places";
import { PageShell } from "@/components/page-shell";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/metadata";
import {
  fetchCityPages,
  fetchCityPlaces,
  type CityPlace,
} from "@/lib/places/cities";

export const dynamicParams = false;

// One request per build instead of one per page and locale.
let citiesPromise: ReturnType<typeof fetchCityPages> | undefined;
const getCities = () => (citiesPromise ??= fetchCityPages());

export async function generateStaticParams() {
  return (await getCities()).map((c) => ({ city: c.slug }));
}

async function loadCity(slug: string) {
  const city = (await getCities()).find((c) => c.slug === slug);
  if (!city) return null;
  let places: CityPlace[] = [];
  if (city.place_count > 0) {
    try {
      places = await fetchCityPlaces(city.city);
    } catch (error) {
      console.warn(`[build] could not load places of ${city.city}:`, error);
    }
  }
  return { ...city, places };
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/city/[city]">) {
  const { locale, city: slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const city = await loadCity(slug);
  if (!city) return {};
  const t = await getTranslations({ locale, namespace: "City" });
  return pageMetadata({
    locale,
    path: `/city/${slug}`,
    title: t("title", { city: city.city }),
    description: t("description", {
      city: city.city,
      count: city.places.length,
    }),
    // An empty city page has nothing for search engines yet.
    index: city.places.length > 0,
  });
}

export default async function CityPage({
  params,
}: PageProps<"/[locale]/city/[city]">) {
  const { locale, city: slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const city = await loadCity(slug);
  if (!city) notFound();
  const t = await getTranslations("City");
  const others = (await getCities()).filter((c) => c.slug !== slug);

  return (
    <PageShell title={t("title", { city: city.city })}>
      <CityPlaces city={city.city} initialData={city.places} />
      {others.length > 0 && (
        <nav aria-labelledby="other-cities" className="flex flex-col gap-2">
          <h2 id="other-cities" className="text-lg font-semibold">
            {t("otherCities")}
          </h2>
          <ul className="flex flex-wrap gap-x-4">
            {others.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/city/${c.slug}`}
                  className="inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline"
                >
                  {c.city}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </PageShell>
  );
}
