import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/constants";

/** Absolute URL of a localized path ("/about" → https://…/fr/about). */
export function localizedUrl(locale: string, path = ""): string {
  return `${SITE_URL}/${locale}${path === "/" ? "" : path}`;
}

/**
 * Canonical URL + hreflang links (SPEC 8.1) for a page that exists in every
 * language. `path` is the part after the locale, e.g. "/about" or "".
 */
export function languageAlternates(
  locale: string,
  path = "",
): NonNullable<Metadata["alternates"]> {
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = localizedUrl(l, path);
  languages["x-default"] = localizedUrl(routing.defaultLocale, path);
  return { canonical: localizedUrl(locale, path), languages };
}

/** Lowercase ASCII words joined by dashes (close to public.slugify in SQL). */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .replace(/ı/g, "i")
    .replace(/ß/g, "ss")
    .replace(/[œŒ]/g, "oe")
    .replace(/[æÆ]/g, "ae")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Serializes JSON-LD safely inside a <script> tag (no "</script>" breakout). */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
