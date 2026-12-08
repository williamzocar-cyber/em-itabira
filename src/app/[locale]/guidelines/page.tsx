import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageShell } from "@/components/page-shell";
import { Section } from "@/components/static/text-blocks";
import { routing } from "@/i18n/routing";
import { pageMetadata } from "@/lib/metadata";
import en from "../../../../messages/en.json";

type Key = keyof typeof en.Guidelines.sections;
const KEYS = Object.keys(en.Guidelines.sections) as Key[];

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/guidelines">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Guidelines" });
  return pageMetadata({
    locale,
    path: "/guidelines",
    title: t("title"),
    description: t("description"),
  });
}

export default async function GuidelinesPage({
  params,
}: PageProps<"/[locale]/guidelines">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Guidelines");

  return (
    <PageShell title={t("title")}>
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
