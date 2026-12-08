import { describe, expect, it } from "vitest";
import { jsonLdString, languageAlternates, slugify } from "./seo";

describe("languageAlternates", () => {
  it("gives the canonical URL and one hreflang link per language", () => {
    const alt = languageAlternates("tr", "/about");
    expect(alt.canonical).toBe("https://em-itabira.vercel.app/tr/about");
    expect(alt.languages).toEqual({
      "pt-BR": "https://em-itabira.vercel.app/pt-BR/about",
      fr: "https://em-itabira.vercel.app/fr/about",
      tr: "https://em-itabira.vercel.app/tr/about",
      en: "https://em-itabira.vercel.app/en/about",
      "x-default": "https://em-itabira.vercel.app/pt-BR/about",
    });
  });

  it("handles the home page", () => {
    expect(languageAlternates("en").canonical).toBe(
      "https://em-itabira.vercel.app/en",
    );
  });
});

describe("slugify", () => {
  it.each([
    ["Itabira", "itabira"],
    ["Ipoema", "ipoema"],
    ["São José", "sao-jose"],
    ["João Monlevade", "joao-monlevade"],
    ["Çağlayan Işıklı", "caglayan-isikli"],
    ["Mœurs & Œuvre", "moeurs-oeuvre"],
  ])("%s → %s", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });
});

describe("jsonLdString", () => {
  it("cannot close the script tag", () => {
    expect(jsonLdString({ name: "</script><script>x" })).not.toContain("<");
  });
});
