import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ModerationScreen } from "@/components/moderation/moderation-screen";
import { routing } from "@/i18n/routing";
import { APP_NAME } from "@/lib/constants";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/moderation">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Moderation" });
  // Account pages are not useful in search results.
  return { title: `${t("title")} · ${APP_NAME}`, robots: { index: false } };
}

export default async function Page({
  params,
}: PageProps<"/[locale]/moderation">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <ModerationScreen />;
}
