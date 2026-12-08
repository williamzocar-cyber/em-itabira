import { afterEach, describe, expect, it, vi } from "vitest";
import { countryLanguage, reverseGeocode } from "./geocode";

afterEach(() => vi.unstubAllGlobals());

/** Fake Nominatim: the city name depends on the requested language. */
function stubNominatim() {
  const languages: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const language = new URL(url).searchParams.get("accept-language") ?? "";
      languages.push(language);
      const city = language === "tr" ? "İtabira" : "Itabira";
      return new Response(
        JSON.stringify({
          place_id: 1,
          lat: "-19.62",
          lon: "-43.23",
          display_name: city,
          address: { road: "Rua X", city, country_code: "br" },
        }),
      );
    }),
  );
  return languages;
}

describe("reverseGeocode", () => {
  it("stores the address in the country's language, not the user's", async () => {
    const languages = stubNominatim();
    const result = await reverseGeocode({ lat: -19.62, lng: -43.23 }, "tr");
    expect(result?.city).toBe("Itabira");
    expect(languages).toEqual(["tr", "pt-BR"]);
  });

  it("asks only once when the user already speaks the country's language", async () => {
    const languages = stubNominatim();
    const result = await reverseGeocode(
      { lat: -19.6201, lng: -43.2301 },
      "pt-BR",
    );
    expect(result?.city).toBe("Itabira");
    expect(languages).toEqual(["pt-BR"]);
  });
});

describe("countryLanguage", () => {
  it("knows the pilot countries and ignores unknown ones", () => {
    expect(countryLanguage("br")).toBe("pt-BR");
    expect(countryLanguage("FR")).toBe("fr");
    expect(countryLanguage("ZZ")).toBeNull();
  });
});
