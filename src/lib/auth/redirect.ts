import { routing } from "@/i18n/routing";

/**
 * Only same-site paths are accepted as "where to go after sign-in", so a crafted
 * link like /login?next=https://evil.example cannot send users elsewhere.
 * Returns a path without the locale prefix (next-intl adds it).
 */
export function safeNextPath(next: string | null | undefined): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\")
  ) {
    return "/";
  }
  // Drop a locale prefix if present: "/tr/add" -> "/add", "/pt-BR/add" -> "/add"
  const match = /^\/([a-z]{2}(?:-[A-Z]{2})?)(\/.*)?$/.exec(next);
  if (match && (routing.locales as readonly string[]).includes(match[1])) {
    return match[2] ?? "/";
  }
  return next;
}

/** Absolute URL of the auth callback page for a locale, carrying the next path. */
export function authCallbackUrl(
  origin: string,
  locale: string,
  next: string,
): string {
  const url = new URL(`/${locale}/auth/callback`, origin);
  const path = safeNextPath(next);
  if (path !== "/") url.searchParams.set("next", path);
  return url.toString();
}

/** "Gönüllü #1234"-style fallback name derived from the user id (SPEC 5.1). */
export function volunteerNumber(userId: string): string {
  const digits = userId.replace(/[^0-9]/g, "");
  return (digits.slice(-4) || "0").padStart(4, "0");
}
