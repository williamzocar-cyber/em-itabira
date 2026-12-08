import { routing, type Locale } from "@/i18n/routing";

/** Locales written right-to-left. Empty for now; Arabic will be added later (SPEC 11). */
const RTL_LOCALES: readonly string[] = ["ar"];

export function isLocale(value: string | null | undefined): value is Locale {
  return (
    typeof value === "string" &&
    (routing.locales as readonly string[]).includes(value)
  );
}

/**
 * Picks the best supported locale from a browser language list
 * (e.g. navigator.languages = ["tr-TR", "en-US"]). Falls back to the default.
 */
export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const lower = language.toLowerCase();
    // Exact match first: "pt-BR" is a locale, "pt" alone is not.
    const exact = (routing.locales as readonly string[]).find(
      (l) => l.toLowerCase() === lower,
    );
    if (exact) return exact as Locale;
    // Then the primary subtag: "pt-PT" -> "pt-BR", "tr-TR" -> "tr".
    const primary = lower.split("-")[0];
    const byPrimary = (routing.locales as readonly string[]).find(
      (l) => l.toLowerCase().split("-")[0] === primary,
    );
    if (byPrimary) return byPrimary as Locale;
  }
  return routing.defaultLocale;
}

export function getDirection(locale: string): "ltr" | "rtl" {
  return RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
}
