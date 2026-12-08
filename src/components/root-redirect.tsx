"use client";

import { useEffect } from "react";
import { LOCALE_STORAGE_KEY } from "@/lib/constants";
import { detectLocale, isLocale } from "@/lib/locale";

function readStoredLocale(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Static export has no middleware, so "/" picks the language in the browser (SPEC 2.1). */
export function RootRedirect() {
  useEffect(() => {
    const stored = readStoredLocale();
    const locale = isLocale(stored)
      ? stored
      : detectLocale(navigator.languages);
    window.location.replace(`/${locale}`);
  }, []);

  return null;
}
