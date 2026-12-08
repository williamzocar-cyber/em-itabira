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

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/mapa">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Menu" });
  return pageMetadata({ locale, path: "/mapa", title: t("map") });
}

/**
 * The full map screen, formerly the home page. HomeScreen reads the URL
 * (filters, selected place, ?lat&lng from "near me"), so it renders in the
 * browser; the static HomeShell stands in until then.
 */
export default async function MapaPage({
  params,
}: PageProps<"/[locale]/mapa">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Map");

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
