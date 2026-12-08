import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageShell } from "@/components/page-shell";
import { Section } from "@/components/static/text-blocks";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/metadata";
import en from "../../../../messages/en.json";

type Key = keyof typeof en.Privacy.sections;
const KEYS = Object.keys(en.Privacy.sections) as Key[];

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/privacy">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Privacy" });
  return pageMetadata({
    locale,
    path: "/privacy",
    title: t("title"),
    description: t("description"),
  });
}

export default async function PrivacyPage({
  params,
}: PageProps<"/[locale]/privacy">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Privacy");

  return (
    <PageShell title={t("title")}>
      <p className="text-sm text-muted-foreground">{t("updated")}</p>
      {KEYS.map((key) => (
        <Section
          key={key}
          id={key}
          title={t(`sections.${key}.title`)}
          body={t.raw(`sections.${key}.body`) as string}
        />
      ))}
    </PageShell>
  );
}
