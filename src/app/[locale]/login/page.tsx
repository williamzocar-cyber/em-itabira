import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { LoginScreen } from "@/components/auth/login-screen";
import { routing } from "@/i18n/routing";
import { APP_NAME } from "@/lib/constants";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/login">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Auth" });
  // Account pages are not useful in search results.
  return { title: `${t("title")} · ${APP_NAME}`, robots: { index: false } };
}

export default async function Page({ params }: PageProps<"/[locale]/login">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  );
}
