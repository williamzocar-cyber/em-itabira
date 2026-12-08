import { describe, expect, it } from "vitest";
import { getOpenState, groupByWeekday, localClock } from "./hours";
import type { OpeningRange } from "./schema";

// Same fixture as the restaurant hours in the SQL tests:
// Mon–Thu 11:00–23:00, Fri–Sat 11:00–01:00 (past midnight), Sunday closed.
const RESTAURANT: OpeningRange[] = [
  ...[0, 1, 2, 3].map((weekday) => ({
    weekday,
    opens: "11:00",
    closes: "23:00",
  })),
  { weekday: 4, opens: "11:00", closes: "01:00" },
  { weekday: 5, opens: "11:00", closes: "01:00" },
];
const TZ = "America/Sao_Paulo";
// 2026-12-05 is a Saturday. São Paulo is UTC-3 all year (no DST).
const at = (iso: string) => new Date(iso);

describe("localClock", () => {
  it("uses the place's time zone", () => {
    expect(localClock(at("2026-12-05T03:30:00Z"), TZ)).toEqual({
      weekday: 5,
      minutes: 30,
    });
    expect(localClock(at("2026-07-01T15:00:00Z"), TZ)).toEqual({
      weekday: 2,
      minutes: 12 * 60,
    });
  });
});

describe("getOpenState", () => {
  it("handles always and unknown", () => {
    expect(getOpenState("always", [], TZ)).toEqual({ kind: "always" });
    expect(getOpenState("unknown", [], TZ)).toEqual({ kind: "unknown" });
  });

  it("is open during a normal range", () => {
    expect(
      getOpenState("custom", RESTAURANT, TZ, at("2026-12-07T18:00:00Z")),
    ).toEqual({
      kind: "open",
      until: "23:00",
    });
  });

  it("is open after midnight thanks to the previous day's range", () => {
    // Saturday 00:30 local
    expect(
      getOpenState("custom", RESTAURANT, TZ, at("2026-12-05T03:30:00Z")),
    ).toEqual({
      kind: "open",
      until: "01:00",
    });
  });

  it("opens exactly at opening time and closes exactly at closing time", () => {
    expect(
      getOpenState("custom", RESTAURANT, TZ, at("2026-12-07T14:00:00Z")).kind,
    ).toBe("open");
    expect(
      getOpenState("custom", RESTAURANT, TZ, at("2026-12-08T02:00:00Z")).kind,
    ).toBe("closed");
  });

  it("gives the next opening later today", () => {
    // Monday 08:00 local
    expect(
      getOpenState("custom", RESTAURANT, TZ, at("2026-12-07T11:00:00Z")),
    ).toEqual({
      kind: "closed",
      next: { dayOffset: 0, weekday: 0, at: "11:00" },
    });
  });

  it("skips closed days to find the next opening", () => {
    // Sunday 12:00 local → Monday 11:00
    expect(
      getOpenState("custom", RESTAURANT, TZ, at("2026-12-06T15:00:00Z")),
    ).toEqual({
      kind: "closed",
      next: { dayOffset: 1, weekday: 0, at: "11:00" },
    });
  });

  it("is closed with no next opening when there are no ranges", () => {
    expect(getOpenState("custom", [], TZ, at("2026-12-06T15:00:00Z"))).toEqual({
      kind: "closed",
      next: null,
    });
  });
});

describe("groupByWeekday", () => {
  it("returns 7 sorted days", () => {
    const days = groupByWeekday([
      { weekday: 2, opens: "14:00", closes: "18:00" },
      { weekday: 2, opens: "09:00", closes: "12:00" },
    ]);
    expect(days).toHaveLength(7);
    expect(days[2].map((r) => r.opens)).toEqual(["09:00", "14:00"]);
    expect(days[6]).toEqual([]);
  });
});
