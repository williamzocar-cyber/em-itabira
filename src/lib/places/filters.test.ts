import { describe, expect, it } from "vitest";
import {
  countActiveFilters,
  DEFAULT_FILTERS,
  hasFilterParams,
  parseFilters,
  toRpcFilters,
  writeFilters,
  type PlaceFilters,
} from "./filters";

const SAMPLE: PlaceFilters = {
  categories: ["restaurante", "padaria"],
  openNow: true,
  verifiedOnly: false,
  includeClosed: true,
};

describe("URL round trip", () => {
  it("writes and reads back the same filters", () => {
    expect(parseFilters(writeFilters(SAMPLE))).toEqual(SAMPLE);
  });

  it("uses short, readable keys", () => {
    expect(writeFilters(SAMPLE).toString()).toBe(
      "cat=restaurante%2Cpadaria&open=1&closed=1",
    );
  });

  it("keeps unrelated params such as the selected place", () => {
    const params = writeFilters(
      DEFAULT_FILTERS,
      new URLSearchParams("place=abc&open=1"),
    );
    expect(params.toString()).toBe("place=abc");
  });

  it("ignores unknown or malformed values", () => {
    expect(
      parseFilters(
        new URLSearchParams("cat=restaurante,mosque,restaurante&open=yes"),
      ),
    ).toEqual({ ...DEFAULT_FILTERS, categories: ["restaurante"] });
  });

  it("detects whether the URL carries filters", () => {
    expect(hasFilterParams(new URLSearchParams("place=x"))).toBe(false);
    expect(hasFilterParams(new URLSearchParams("verified=1"))).toBe(true);
  });
});

describe("toRpcFilters", () => {
  it("maps to the RPC argument names", () => {
    expect(toRpcFilters(SAMPLE)).toEqual({
      categories: ["restaurante", "padaria"],
      filters: {
        open_now: true,
        include_closed: true,
      },
    });
  });

  it("sends null categories and an empty object by default", () => {
    expect(toRpcFilters(DEFAULT_FILTERS)).toEqual({
      categories: null,
      filters: {},
    });
  });
});

describe("countActiveFilters", () => {
  it("counts each category and each switch", () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0);
    expect(countActiveFilters(SAMPLE)).toBe(4);
  });
});
