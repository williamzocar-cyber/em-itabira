"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPin, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { CategoryIcon } from "@/components/places/category-icon";
import type { LngLat } from "@/lib/geo";
import { searchAddresses } from "@/lib/geocode";
import { PLACE_CATEGORIES } from "@/lib/places/schema";
import { getSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const placeHitSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  category: z.enum(PLACE_CATEGORIES),
  lng: z.number(),
  lat: z.number(),
  city: z.string().nullable(),
});

async function searchPlaces(query: string) {
  const { data, error } = await getSupabase().rpc("search_places", { query });
  if (error) throw error;
  return z.array(placeHitSchema).parse(data);
}

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

type Result =
  | {
      kind: "place";
      id: string;
      label: string;
      detail: string | null;
      point: LngLat;
      category: (typeof PLACE_CATEGORIES)[number];
    }
  | { kind: "address"; id: string; label: string; point: LngLat };

/** Place-name and address search (SPEC 8.2, 9.4) as an accessible combobox. */
export function SearchBox({
  onSelectPlace,
  onSelectAddress,
  embedded = false,
}: {
  onSelectPlace: (id: string, point: LngLat) => void;
  onSelectAddress: (point: LngLat) => void;
  /** Inside a larger pill: no own border, and results open under the whole pill. */
  embedded?: boolean;
}) {
  const t = useTranslations("Search");
  const locale = useLocale();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const query = useDebounced(text.trim(), 400);

  const places = useQuery({
    queryKey: ["search", "places", query],
    queryFn: () => searchPlaces(query),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
  });
  const addresses = useQuery({
    queryKey: ["search", "addresses", query, locale],
    queryFn: ({ signal }) => searchAddresses(query, locale, signal),
    enabled: query.length >= 3,
    staleTime: 30 * 60_000,
    retry: false,
  });

  const results = useMemo<Result[]>(
    () => [
      ...(places.data ?? []).map((p) => ({
        kind: "place" as const,
        id: p.id,
        label: p.name,
        detail: p.city,
        point: { lng: p.lng, lat: p.lat },
        category: p.category,
      })),
      ...(addresses.data ?? []).map((a) => ({
        kind: "address" as const,
        id: String(a.id),
        label: a.label,
        point: a.point,
      })),
    ],
    [places.data, addresses.data],
  );

  const loading =
    (query.length >= 2 && places.isFetching) ||
    (query.length >= 3 && addresses.isFetching);
  const showPanel = open && query.length >= 2;

  function choose(result: Result) {
    if (result.kind === "place") onSelectPlace(result.id, result.point);
    else onSelectAddress(result.point);
    setText(result.label);
    setOpen(false);
    inputRef.current?.blur();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter" && showPanel && results[active]) {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const placeResults = results.filter((r) => r.kind === "place");
  const addressResults = results.filter((r) => r.kind === "address");
  const optionId = (index: number) => `${listId}-option-${index}`;

  const renderOption = (result: Result) => {
    const index = results.indexOf(result);
    return (
      <li
        key={`${result.kind}-${result.id}`}
        id={optionId(index)}
        role="option"
        aria-selected={index === active}
        onMouseDown={(e) => e.preventDefault()} // keep focus in the input
        onClick={() => choose(result)}
        className={cn(
          "flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm [&_svg]:size-4 [&_svg]:shrink-0",
          index === active ? "bg-muted" : "hover:bg-muted/60",
        )}
      >
        {result.kind === "place" ? (
          <CategoryIcon category={result.category} />
        ) : (
          <MapPin aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{result.label}</span>
          {result.kind === "place" && result.detail && (
            <span className="block truncate text-xs text-muted-foreground">
              {result.detail}
            </span>
          )}
        </span>
      </li>
    );
  };

  return (
    <div className={cn("min-w-0 flex-1", !embedded && "relative")}>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-label={t("label")}
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            showPanel && active >= 0 ? optionId(active) : undefined
          }
          placeholder={t("placeholder")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className={cn(
            "h-11 w-full ps-9 pe-10 text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden",
            embedded
              ? "rounded-full bg-transparent focus-visible:bg-muted/60"
              : "rounded-full border bg-background/95 shadow-md focus-visible:ring-3 focus-visible:ring-ring/50",
          )}
        />
        {text && (
          <button
            type="button"
            aria-label={t("clear")}
            onClick={() => {
              setText("");
              inputRef.current?.focus();
            }}
            className="absolute end-0 top-0 inline-flex size-11 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>
      <div
        className={cn(
          "absolute inset-x-0 top-full z-30 mt-2 max-h-[60dvh] overflow-y-auto rounded-xl border bg-background shadow-lg",
          !showPanel && "hidden",
        )}
      >
        <ul id={listId} role="listbox" aria-label={t("label")}>
          {placeResults.length > 0 && (
            <li
              role="presentation"
              className="px-3 pt-2 text-xs font-semibold text-muted-foreground uppercase"
            >
              {t("places")}
            </li>
          )}
          {placeResults.map(renderOption)}
          {addressResults.length > 0 && (
            <li
              role="presentation"
              className="px-3 pt-2 text-xs font-semibold text-muted-foreground uppercase"
            >
              {t("addresses")}
            </li>
          )}
          {addressResults.map(renderOption)}
        </ul>
        <p
          className="px-3 py-2 text-xs text-muted-foreground"
          aria-live="polite"
        >
          {loading
            ? t("searching")
            : results.length === 0
              ? t("noResults")
              : t("attribution")}
        </p>
      </div>
    </div>
  );
}
