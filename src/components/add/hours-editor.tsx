"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePlaceFormat } from "@/components/places/use-place-format";
import { Button } from "@/components/ui/button";
import { groupByWeekday } from "@/lib/places/hours";
import type { OpeningRange } from "@/lib/places/schema";

const timeClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 rounded-lg border px-2 text-base tabular-nums outline-none focus-visible:ring-3";

/** Day-by-day opening hours. No range on a day = closed that day (SPEC 5.1). */
export function HoursEditor({
  value,
  onChange,
}: {
  value: OpeningRange[];
  onChange: (value: OpeningRange[]) => void;
}) {
  const t = useTranslations("Add.hours");
  const { weekdayName } = usePlaceFormat();
  const days = groupByWeekday(value);

  const setDay = (weekday: number, ranges: OpeningRange[]) =>
    onChange([...value.filter((r) => r.weekday !== weekday), ...ranges]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">{t("overnightHint")}</p>
      {days.map((ranges, weekday) => {
        const name = weekdayName(weekday);
        const closed = ranges.length === 0;
        return (
          <fieldset
            key={weekday}
            className="flex flex-col gap-2 rounded-lg border p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <legend className="font-medium capitalize">{name}</legend>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={closed}
                  onChange={(e) =>
                    setDay(
                      weekday,
                      e.target.checked
                        ? []
                        : [{ weekday, opens: "09:00", closes: "21:00" }],
                    )
                  }
                />
                {t("closed")}
              </label>
            </div>
            {ranges.map((range, index) => (
              <div key={index} className="flex items-end gap-2">
                <label className="flex flex-1 flex-col gap-1 text-xs">
                  {t("opens")}
                  <input
                    type="time"
                    className={timeClass}
                    value={range.opens}
                    onChange={(e) =>
                      setDay(
                        weekday,
                        ranges.map((r, i) =>
                          i === index ? { ...r, opens: e.target.value } : r,
                        ),
                      )
                    }
                  />
                </label>
                <label className="flex flex-1 flex-col gap-1 text-xs">
                  {t("closes")}
                  <input
                    type="time"
                    className={timeClass}
                    value={range.closes}
                    onChange={(e) =>
                      setDay(
                        weekday,
                        ranges.map((r, i) =>
                          i === index ? { ...r, closes: e.target.value } : r,
                        ),
                      )
                    }
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  className="size-11 shrink-0"
                  aria-label={`${t("removeRange")} (${name})`}
                  onClick={() =>
                    setDay(
                      weekday,
                      ranges.filter((_, i) => i !== index),
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {!closed && ranges.length < 3 && (
              <Button
                type="button"
                variant="ghost"
                className="h-11 self-start"
                onClick={() =>
                  setDay(weekday, [
                    ...ranges,
                    { weekday, opens: "14:00", closes: "18:00" },
                  ])
                }
              >
                <Plus aria-hidden="true" />
                {t("addRange")}
              </Button>
            )}
          </fieldset>
        );
      })}
      <Button
        type="button"
        variant="outline"
        className="h-11 self-start"
        onClick={() =>
          onChange(
            [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) =>
              days[0].map((r) => ({ ...r, weekday })),
            ),
          )
        }
      >
        {t("copyToAll")}
      </Button>
    </div>
  );
}
