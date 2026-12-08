import { describe, expect, it } from "vitest";
import { detectLocale, getDirection, isLocale } from "./locale";

describe("detectLocale", () => {
  it("matches the primary language subtag", () => {
    expect(detectLocale(["tr-TR", "en-US"])).toBe("tr");
    expect(detectLocale(["en-GB"])).toBe("en");
    expect(detectLocale(["FR-be"])).toBe("fr");
  });

  it("matches pt-BR exactly", () => {
    expect(detectLocale(["pt-BR", "en-US"])).toBe("pt-BR");
    expect(detectLocale(["pt-PT"])).toBe("pt-BR");
  });

  it("skips unsupported languages and keeps browser order", () => {
    expect(detectLocale(["de-DE", "en-US", "tr"])).toBe("en");
  });

  it("falls back to Brazilian Portuguese", () => {
    expect(detectLocale(["de-DE", "es"])).toBe("pt-BR");
    expect(detectLocale([])).toBe("pt-BR");
  });
});

describe("isLocale", () => {
  it("accepts only supported locales", () => {
    expect(isLocale("pt-BR")).toBe(true);
    expect(isLocale("tr")).toBe(true);
    expect(isLocale("de")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});

describe("getDirection", () => {
  it("is ltr for current locales and rtl for Arabic", () => {
    expect(getDirection("fr")).toBe("ltr");
    expect(getDirection("ar")).toBe("rtl");
  });
});
