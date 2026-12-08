"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";
import { distanceParts } from "@/lib/geo";
import type { OpenState } from "@/lib/places/hours";

// Monday 1 January 2024: used to get localized weekday names from Intl.
const MONDAY = Date.UTC(2024, 0, 1, 12);

export function usePlaceFormat() {
  const locale = useLocale();
  const format = useFormatter();
  const tOpen = useTranslations("Open");

  const weekdayName = useCallback(
    (weekday: number, style: "long" | "short" = "long") =>
      new Intl.DateTimeFormat(locale, {
        weekday: style,
        timeZone: "UTC",
      }).format(MONDAY + weekday * 86_400_000),
    [locale],
  );

  const distance = useCallback(
    (meters: number) => {
      const { value, unit } = distanceParts(meters);
      return format.number(value, {
        style: "unit",
        unit,
        unitDisplay: "short",
        maximumFractionDigits: 1,
      });
    },
    [format],
  );

  const openState = useCallback(
    (state: OpenState) => {
      switch (state.kind) {
        case "always":
          return tOpen("always");
        case "unknown":
          return tOpen("unknown");
        case "open":
          return tOpen("openUntil", { time: state.until });
        case "closed":
          if (!state.next) return tOpen("closed");
          return state.next.dayOffset === 0
            ? tOpen("closedOpensToday", { time: state.next.at })
            : tOpen("closedOpensOn", {
                day: weekdayName(state.next.weekday),
                time: state.next.at,
              });
      }
    },
    [tOpen, weekdayName],
  );

  return { weekdayName, distance, openState, format };
}
