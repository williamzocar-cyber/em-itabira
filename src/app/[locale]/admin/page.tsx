import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminScreen } from "@/components/admin/admin-screen";
import { routing } from "@/i18n/routing";
import { APP_NAME } from "@/lib/constants";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Admin" });
  // Account pages are not useful in search results.
  return { title: `${t("title")} · ${APP_NAME}`, robots: { index: false } };
}

export default async function Page({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <AdminScreen />;
}
