"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { countActiveFilters, type PlaceFilters } from "@/lib/places/filters";
import { cn } from "@/lib/utils";

export const chipClass =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm whitespace-nowrap shadow-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
export const chipOff = "border-border bg-background hover:bg-muted";
export const chipOn =
  "border-primary bg-primary font-medium text-primary-foreground";

/**
 * Chip row above the map: "Filters" opens the full dialog (SPEC 8.3), with the
 * number of active filters. Extra chips (the list toggle) come first.
 */
export function QuickFilters({
  filters,
  onOpenAll,
  className,
  children,
}: {
  filters: PlaceFilters;
  onOpenAll: () => void;
  className?: string;
  /** Extra chips shown first (e.g. the list toggle on larger screens). */
  children?: React.ReactNode;
}) {
  const t = useTranslations("Filters");
  const count = countActiveFilters(filters);

  return (
    <div
      role="group"
      aria-label={t("chips.label")}
      className={cn("flex gap-2", className)}
    >
      {children}
      <button
        type="button"
        onClick={onOpenAll}
        aria-haspopup="dialog"
        aria-label={count > 0 ? t("buttonCount", { count }) : t("button")}
        className={cn(chipClass, count > 0 ? chipOn : chipOff)}
      >
        <SlidersHorizontal aria-hidden="true" className="size-4" />
        <span aria-hidden="true">{t("button")}</span>
        {count > 0 && (
          <span
            aria-hidden="true"
            className="flex size-5 items-center justify-center rounded-full bg-primary-foreground text-[11px] font-semibold text-primary"
          >
            {count}
          </span>
        )}
      </button>
    </div>
  );
}
