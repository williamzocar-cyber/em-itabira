import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { HomeScreen } from "@/components/home/home-screen";
import { HomeShell } from "@/components/home/home-shell";
import {
  MAP_ATTRIBUTION_POSITION,
  MapAttribution,
} from "@/components/map/map-attribution";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/metadata";

export async function generateMetadata({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  return pageMetadata({ locale, path: "" });
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Map");

  // HomeScreen reads the URL (filters, selected place), so it renders in the
  // browser; the static HomeShell stands in until then. The map credits sit
  // outside that swap, so the same element stays from the first paint on.
  return (
    <>
      <Suspense fallback={<HomeShell locale={locale} />}>
        <HomeScreen />
      </Suspense>
      <MapAttribution
        dataFrom={t("attributionData")}
        className={MAP_ATTRIBUTION_POSITION}
      />
    </>
  );
}
