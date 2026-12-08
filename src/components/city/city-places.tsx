"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { LazyMount } from "@/components/lazy-mount";
import { CATEGORY_ICONS } from "@/components/places/category-icon";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { placePath } from "@/lib/places/api";
import {
  fetchCityPlaces,
  groupByCategory,
  type CityPlace,
} from "@/lib/places/cities";
import { cn } from "@/lib/utils";

// MapLibre is heavy: load it after the list, in the browser only.
const CityMap = dynamic(() => import("./city-map").then((m) => m.CityMap), {
  ssr: false,
  loading: () => <div className="h-64 rounded-2xl bg-muted" />,
});

/**
 * City page body. The list comes from the static build (SEO) and is refreshed
 * from Supabase in the browser, so places added since the build show up too.
 */
export function CityPlaces({
  city,
  initialData,
}: {
  city: string;
  initialData: CityPlace[];
}) {
  const t = useTranslations("City");
  const tCategory = useTranslations("Categories");
  const tStatus = useTranslations("Status");
  const query = useQuery({
    queryKey: ["city", city],
    queryFn: () => fetchCityPlaces(city),
    initialData,
    initialDataUpdatedAt: 0,
  });
  const places = query.data;

  return (
    <>
      <p className="text-muted-foreground">
        {t("count", { count: places.length })}
      </p>
      {places.length > 0 && (
        <LazyMount placeholder={<div className="h-64 rounded-2xl bg-muted" />}>
          <CityMap label={t("mapLabel", { city })} places={places} />
        </LazyMount>
      )}
      <Link
        href="/mapa"
        className={cn(
          buttonVariants({ variant: "outline" }),
          "h-11 self-start px-4",
        )}
      >
        <MapPin aria-hidden="true" />
        {t("openMap")}
      </Link>
      {places.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        groupByCategory(places).map(({ category, places: group }) => {
          const Icon = CATEGORY_ICONS[category];
          return (
            <section
              key={category}
              aria-labelledby={`cat-${category}`}
              className="flex flex-col gap-2"
            >
              <h2
                id={`cat-${category}`}
                className="flex items-center gap-2 text-lg font-semibold"
              >
                <Icon aria-hidden="true" className="size-5 text-primary" />
                {tCategory(category)}
              </h2>
              <ul className="flex flex-col divide-y rounded-xl border">
                {group.map((place) => (
                  <li key={place.id}>
                    <Link
                      href={placePath(place)}
                      className="flex min-h-14 flex-col justify-center px-4 py-2 hover:bg-muted"
                    >
                      <span className="font-medium">{place.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {[
                          place.address,
                          place.status === "verified"
                            ? null
                            : tStatus(place.status),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}
