import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS } from "@/lib/places/filters";
import type { PlacePin } from "@/lib/places/schema";
import {
  isNetworkError,
  matchesFilters,
  pinsFromAreas,
  type SavedArea,
} from "./store";

const pin = (
  id: string,
  lng: number,
  lat: number,
  extra: Partial<PlacePin> = {},
): PlacePin => ({
  id,
  slug: id,
  name: id,
  category: "restaurante",
  lng,
  lat,
  status: "verified",
  is_open: true,
  is_stale: false,
  ...extra,
});
const BOX = { minLng: -43.3, minLat: -19.7, maxLng: -43.2, maxLat: -19.6 };

describe("pinsFromAreas (offline map data)", () => {
  const areas: SavedArea[] = [
    {
      bbox: BOX,
      filtersKey: "",
      savedAt: 1000,
      pins: [
        pin("a", -43.25, -19.65, { name: "old" }),
        pin("far", -43.1, -19.65),
      ],
    },
    {
      bbox: BOX,
      filtersKey: "",
      savedAt: 2000,
      pins: [
        pin("a", -43.25, -19.65, { name: "new" }),
        pin("b", -43.29, -19.69),
      ],
    },
  ];

  it("merges saved areas, keeps the newest copy and only what is inside the view", () => {
    const { pins, savedAt } = pinsFromAreas(areas, BOX, DEFAULT_FILTERS);
    expect(pins.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(pins.find((p) => p.id === "a")?.name).toBe("new");
    expect(savedAt).toBe(2000);
  });

  it("returns nothing when nothing was saved", () => {
    expect(pinsFromAreas([], BOX, DEFAULT_FILTERS)).toEqual({
      pins: [],
      savedAt: null,
    });
  });
});

describe("matchesFilters (same rules as the server)", () => {
  it("applies the visible filters to saved places", () => {
    expect(
      matchesFilters(pin("x", 0, 0, { status: "closed" }), DEFAULT_FILTERS),
    ).toBe(false);
    expect(
      matchesFilters(pin("x", 0, 0, { status: "closed" }), {
        ...DEFAULT_FILTERS,
        includeClosed: true,
      }),
    ).toBe(true);
    expect(
      matchesFilters(pin("x", 0, 0, { status: "unverified" }), {
        ...DEFAULT_FILTERS,
        verifiedOnly: true,
      }),
    ).toBe(false);
    expect(
      matchesFilters(pin("x", 0, 0), {
        ...DEFAULT_FILTERS,
        categories: ["clinica_saude"],
      }),
    ).toBe(false);
    expect(
      matchesFilters(pin("x", 0, 0, { is_open: null }), {
        ...DEFAULT_FILTERS,
        openNow: true,
      }),
    ).toBe(false);
  });
});

describe("isNetworkError", () => {
  it("recognises lost connections, not server refusals", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError({ message: "TypeError: Load failed" })).toBe(true);
    expect(isNetworkError({ message: "rate_limited" })).toBe(false);
  });
});
