import type { HoursType, OpeningRange } from "./schema";

/** Weekday and minutes-since-midnight of `now` in the place's time zone. 0 = Monday. */
export function localClock(
  now: Date,
  timeZone: string,
): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return {
    weekday: weekdays.indexOf(get("weekday")),
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

export type OpenState =
  | { kind: "always" }
  | { kind: "unknown" }
  /** until = closing time "HH:MM" */
  | { kind: "open"; until: string }
  /** next opening, if any in the coming week; dayOffset 0 = later today */
  | {
      kind: "closed";
      next: { dayOffset: number; weekday: number; at: string } | null;
    };

/**
 * Same rules as the SQL function place_is_open (supabase/migrations):
 * closes < opens means the range runs past midnight.
 */
export function getOpenState(
  hoursType: HoursType,
  hours: readonly OpeningRange[],
  timeZone: string,
  now: Date = new Date(),
): OpenState {
  if (hoursType === "always") return { kind: "always" };
  if (hoursType === "unknown") return { kind: "unknown" };

  const { weekday: today, minutes } = localClock(now, timeZone);
  const yesterday = (today + 6) % 7;

  for (const range of hours) {
    const opens = toMinutes(range.opens);
    const closes = toMinutes(range.closes);
    const overnight = closes < opens;
    if (range.weekday === today) {
      if (!overnight && minutes >= opens && minutes < closes)
        return { kind: "open", until: range.closes };
      if (overnight && minutes >= opens)
        return { kind: "open", until: range.closes };
    }
    if (range.weekday === yesterday && overnight && minutes < closes) {
      return { kind: "open", until: range.closes };
    }
  }

  // Closed: find the next opening within 7 days.
  for (let offset = 0; offset < 7; offset++) {
    const weekday = (today + offset) % 7;
    const candidates = hours
      .filter((r) => r.weekday === weekday)
      .filter((r) => offset > 0 || toMinutes(r.opens) > minutes)
      .sort((a, b) => toMinutes(a.opens) - toMinutes(b.opens));
    if (candidates.length > 0) {
      return {
        kind: "closed",
        next: { dayOffset: offset, weekday, at: candidates[0].opens },
      };
    }
  }
  return { kind: "closed", next: null };
}

/** Ranges grouped by weekday (0 = Monday) for the hours table. */
export function groupByWeekday(
  hours: readonly OpeningRange[],
): OpeningRange[][] {
  const days: OpeningRange[][] = [[], [], [], [], [], [], []];
  for (const range of hours) days[range.weekday]?.push(range);
  for (const day of days)
    day.sort((a, b) => toMinutes(a.opens) - toMinutes(b.opens));
  return days;
}
