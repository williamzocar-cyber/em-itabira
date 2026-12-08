"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { APP_NAME } from "@/lib/constants";
import { fetchPlaceDetail, OfflineUnavailableError } from "@/lib/places/api";
import { fetchBuiltCities } from "@/lib/places/cities";
import { slugify } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { PlaceCard } from "./place-card";

/**
 * Detail page body, rendered in the browser from Supabase (place pages are not
 * built one by one, SPEC 2.1).
 */
export function PlaceDetailView({ id }: { id: string }) {
  const t = useTranslations("PlaceDetail");
  const tOffline = useTranslations("Offline");
  const query = useQuery({
    queryKey: ["place", id],
    queryFn: () => fetchPlaceDetail(id),
  });
  // Link to the city page only when that page exists in the current build.
  const builtCities = useQuery({
    queryKey: ["built-cities"],
    queryFn: fetchBuiltCities,
    staleTime: Infinity,
    retry: false,
  });
  const citySlug = query.data?.city ? slugify(query.data.city) : null;
  const city = citySlug
    ? builtCities.data?.find((c) => c.slug === citySlug)
    : undefined;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-4">
      <nav className="flex items-center justify-between gap-2">
        <Link
          href="/mapa"
          className={cn(buttonVariants({ variant: "ghost" }), "h-11 px-3")}
        >
          <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
          {t("backToMap")}
        </Link>
        <span className="text-sm font-semibold">{APP_NAME}</span>
      </nav>

      <main className="flex flex-col gap-6">
        {query.data ? (
          <>
            <PlaceCard place={query.data} variant="page" />
            <Link
              href={{ pathname: "/", query: { place: query.data.id } }}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-11 self-start px-4",
              )}
            >
              <MapPin aria-hidden="true" />
              {t("showOnMap")}
            </Link>
            {city && (
              <Link
                href={`/city/${city.slug}`}
                className="inline-flex min-h-11 items-center self-start text-primary underline-offset-4 hover:underline"
              >
                {t("cityLink", { city: city.city })}
              </Link>
            )}
          </>
        ) : query.isPending ? (
          <p className="text-muted-foreground">{t("loading")}</p>
        ) : query.isError ? (
          <p>
            {query.error instanceof OfflineUnavailableError
              ? tOffline("notSaved")
              : t("error")}
          </p>
        ) : (
          <p>{t("notFound")}</p>
        )}
      </main>
    </div>
  );
}
