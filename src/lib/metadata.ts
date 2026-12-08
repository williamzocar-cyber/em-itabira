import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { APP_NAME } from "@/lib/constants";
import { languageAlternates, localizedUrl } from "@/lib/seo";

const OG_LOCALES: Record<string, string> = {
  "pt-BR": "pt_BR",
  fr: "fr_FR",
  tr: "tr_TR",
  en: "en_GB",
};

/**
 * Title, description, canonical + hreflang and Open Graph for a public page
 * (SPEC 8.1). `path` is the part after the locale ("/about", "" for home).
 */
export async function pageMetadata({
  locale,
  path,
  title,
  description,
  index = true,
}: {
  locale: Locale;
  path: string;
  title?: string;
  description?: string;
  index?: boolean;
}): Promise<Metadata> {
  const t = await getTranslations({
    locale,
    namespace: "Metadata",
  });
  const fullTitle = title ? `${title} · ${APP_NAME}` : t("title");
  const text = description ?? t("description");
  return {
    title: fullTitle,
    description: text,
    alternates: languageAlternates(locale, path),
    robots: index ? undefined : { index: false },
    openGraph: {
      type: "website",
      siteName: APP_NAME,
      title: fullTitle,
      description: text,
      url: localizedUrl(locale, path),
      locale: OG_LOCALES[locale],
      images: [{ url: "/og.png", width: 1200, height: 630, alt: t("ogAlt") }],
    },
    twitter: { card: "summary_large_image" },
  };
}
