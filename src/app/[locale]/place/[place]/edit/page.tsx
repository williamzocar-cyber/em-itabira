import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PlaceFromLocation } from "@/components/places/place-from-location";
import { routing } from "@/i18n/routing";
import { APP_NAME } from "@/lib/constants";

export const dynamicParams = false;

/** See ../page.tsx: only the placeholder is built; real URLs use the 404 fallback. */
const PLACEHOLDER = "new";

// URL is /{locale}/place/{id}/edit (SPEC 8.1): the id alone, without the slug.
export function generateStaticParams() {
  return [{ place: PLACEHOLDER }];
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/place/[place]/edit">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Edit" });
  return { title: `${t("title")} · ${APP_NAME}`, robots: { index: false } };
}

export default async function EditPage({
  params,
}: PageProps<"/[locale]/place/[place]/edit">) {
  const { locale, place } = await params;
  if (!hasLocale(routing.locales, locale) || place !== PLACEHOLDER) notFound();
  setRequestLocale(locale);
  return <PlaceFromLocation />;
}
