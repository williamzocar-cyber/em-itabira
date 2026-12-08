import { Amiri, Inter, Readex_Pro } from "next/font/google";

// Self-hosted at build time by next/font: no request to Google at runtime.
// latin-ext covers Turkish (ş ğ ı İ) and French (é è ç œ) characters.
export const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

// Wordmark only ("Em Itabira" next to the logo): a geometric sans from the Kufi
// tradition (chosen 1 December 2026, SPEC 13), while the UI stays in Inter.
export const readexPro = Readex_Pro({
  variable: "--font-readex",
  weight: "600",
  subsets: ["latin"],
  display: "swap",
});

// Arabic text of the hadith on the About page only. Not preloaded, so other
// pages never download it.
export const amiriArabic = Amiri({
  weight: "400",
  subsets: ["arabic"],
  display: "swap",
  preload: false,
});
