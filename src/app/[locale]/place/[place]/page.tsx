import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { PlaceFromLocation } from "@/components/places/place-from-location";
import { routing } from "@/i18n/routing";

export const dynamicParams = false;

/**
 * Place pages are not built one by one (decision: 1 December 2026, SPEC 2.1):
 * with thousands of places the static export would pass the host's file limit.
 * Every /{locale}/place/{id}-{slug} URL is served by 404.html, which renders the
 * place in the browser. This placeholder exists because a static export needs at
 * least one path for a dynamic route.
 */
const PLACEHOLDER = "new";

export function generateStaticParams() {
  return [{ place: PLACEHOLDER }];
}

export const metadata = { robots: { index: false } };

export default async function PlacePage({
  params,
}: PageProps<"/[locale]/place/[place]">) {
  const { locale, place } = await params;
  if (!hasLocale(routing.locales, locale) || place !== PLACEHOLDER) notFound();
  setRequestLocale(locale);
  return <PlaceFromLocation />;
}
