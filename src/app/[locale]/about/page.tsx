import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageShell } from "@/components/page-shell";
import { Section } from "@/components/static/text-blocks";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/about">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "About" });
  return pageMetadata({
    locale,
    path: "/about",
    title: t("title"),
    description: t("description"),
  });
}

export default async function AboutPage({
  params,
}: PageProps<"/[locale]/about">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("About");
  const s = (
    key: "what" | "principles" | "contribute" | "data" | "contact",
  ) => (
    <Section
      id={key}
      title={t(`sections.${key}.title`)}
      body={t.raw(`sections.${key}.body`) as string}
    />
  );

  return (
    <PageShell title={t("title")}>
      {s("what")}
      {s("principles")}
      {s("contribute")}
      {s("data")}
      {s("contact")}
    </PageShell>
  );
}
