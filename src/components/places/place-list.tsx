"use client";

import { useTranslations } from "next-intl";
import type { PlacePin } from "@/lib/places/schema";
import { STATUS_COLORS } from "@/lib/places/status";
import { cn } from "@/lib/utils";
import { PlaceBadges } from "./place-badges";
import { usePlaceFormat } from "./use-place-format";

export interface ListedPlace extends PlacePin {
  distanceM: number;
}

/** Accessible alternative to the map pins (SPEC 13): every pin is also a list item. */
export function PlaceList({
  places,
  onSelect,
  filtered,
}: {
  places: ListedPlace[];
  onSelect: (id: string) => void;
  filtered: boolean;
}) {
  const t = useTranslations("List");
  const tStatus = useTranslations("Status");
  const { distance } = usePlaceFormat();

  if (places.length === 0) {
    return (
      <p className="px-4 py-6 text-center text-sm text-muted-foreground">
        {filtered ? t("emptyFiltered") : t("empty")}
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label={t("title")}>
      {places.map((place) => (
        <li key={place.id}>
          <button
            type="button"
            onClick={() => onSelect(place.id)}
            className={cn(
              "flex w-full flex-col gap-2 px-4 py-3 text-start outline-none hover:bg-muted/60 focus-visible:bg-muted/60",
              (place.is_stale || place.status === "unverified") && "opacity-80",
            )}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: STATUS_COLORS[place.status] }}
                />
                <span className="truncate font-medium">{place.name}</span>
              </span>
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {distance(place.distanceM)}
              </span>
            </span>
            {place.status !== "verified" && (
              <span className="text-xs text-muted-foreground">
                {tStatus(place.status)}
              </span>
            )}
            <PlaceBadges category={place.category} isOpen={place.is_open} />
          </button>
        </li>
      ))}
    </ul>
  );
}
