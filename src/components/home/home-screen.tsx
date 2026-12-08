"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  List,
  LocateFixed,
  Plus,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FiltersDialog } from "@/components/filters/filters-dialog";
import { AccountButton } from "@/components/auth/account-button";
import { PlaceCard } from "@/components/places/place-card";
import { PlaceList, type ListedPlace } from "@/components/places/place-list";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { APP_NAME } from "@/lib/constants";
import {
  distanceMeters,
  roundBbox,
  ITABIRA,
  type Bbox,
  type LngLat,
} from "@/lib/geo";
import { fetchPlaceDetail, fetchPlacesInBbox } from "@/lib/places/api";
import { countActiveFilters } from "@/lib/places/filters";
import { cn } from "@/lib/utils";
import { SearchBox } from "./search-box";
import { useHomeState } from "./use-home-state";
import { LogoMark, Wordmark } from "@/components/brand/logo";
import { AppMenu } from "./app-menu";
import { chipClass, chipOff, chipOn, QuickFilters } from "./quick-filters";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { OfflineBanner } from "@/components/pwa/offline";

// MapLibre needs the browser (WebGL), so it is never rendered at build time.
const PlaceMap = dynamic(
  () => import("@/components/map/place-map").then((m) => m.PlaceMap),
  {
    ssr: false,
  },
);

const MAX_PINS = 500;
/** Used when the map cannot load (no WebGL), so the list still has an area. */
const FALLBACK_BBOX: Bbox = {
  minLng: ITABIRA.lng - 0.12,
  minLat: ITABIRA.lat - 0.08,
  maxLng: ITABIRA.lng + 0.12,
  maxLat: ITABIRA.lat + 0.08,
};

export function HomeScreen() {
  const tMap = useTranslations("Map");
  const tList = useTranslations("List");
  const tDetail = useTranslations("PlaceDetail");
  const tAdd = useTranslations("Add");
  const tMenu = useTranslations("Menu");
  const { filters, setFilters, selectedId, setSelectedId } = useHomeState();

  const [bbox, setBbox] = useState<Bbox | null>(null);
  const [center, setCenter] = useState<LngLat>(ITABIRA);
  const [userLocation, setUserLocation] = useState<LngLat | null>(null);
  const [focus, setFocus] = useState<{
    point: LngLat;
    zoom?: number;
    key: number;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mapAvailable, setMapAvailable] = useState(true);

  // ?lat&lng from the landing page ("near me" / an address search): centre
  // the map on that point once, instead of the Itabira centre. Same
  // render-time adjustment pattern as the ?place focus below.
  const searchParams = useSearchParams();
  const [focusedFromParams, setFocusedFromParams] = useState(false);
  if (!focusedFromParams) {
    const lat = Number(searchParams.get("lat") ?? "");
    const lng = Number(searchParams.get("lng") ?? "");
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setFocusedFromParams(true);
      const point = { lat, lng };
      setUserLocation(point);
      setFocus((prev) => ({
        point,
        zoom: 15,
        key: (prev?.key ?? 0) + 1,
      }));
    }
  }
  // MapLibre is the heaviest part of the app (~300 KB, WebGL setup). Start it
  // only after the screen around it has painted, so text and buttons show and
  // respond first (SPEC 13 performance target).
  const [mapStarted, setMapStarted] = useState(false);
  useEffect(() => {
    let idle = 0;
    const frame = requestAnimationFrame(() => {
      idle = window.requestIdleCallback
        ? window.requestIdleCallback(() => setMapStarted(true), {
            timeout: 1500,
          })
        : window.setTimeout(() => setMapStarted(true), 200);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      window.clearTimeout(idle);
    };
  }, []);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const queryBbox = mapAvailable ? bbox : FALLBACK_BBOX;
  const rounded = queryBbox ? roundBbox(queryBbox) : null;

  const pinsQuery = useQuery({
    queryKey: ["places", "bbox", rounded, filters],
    queryFn: () => fetchPlacesInBbox(rounded as Bbox, filters),
    enabled: rounded !== null,
    placeholderData: keepPreviousData,
  });
  const origin = userLocation ?? center;

  const pins = useMemo(() => pinsQuery.data ?? [], [pinsQuery.data]);
  const listed = useMemo<ListedPlace[]>(
    () =>
      pins
        .map((p) => ({ ...p, distanceM: distanceMeters(origin, p) }))
        .sort((a, b) => a.distanceM - b.distanceM),
    [pins, origin],
  );

  const detailQuery = useQuery({
    queryKey: ["place", selectedId],
    queryFn: () => fetchPlaceDetail(selectedId as string),
    enabled: selectedId !== null,
  });

  const locate = useCallback(
    (silent: boolean) => {
      if (!("geolocation" in navigator)) {
        if (!silent) setNotice(tMap("locationUnavailable"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          // Stays in this browser tab: never sent to the server (SPEC 1.3).
          const point = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          };
          setUserLocation(point);
          setFocus({ point, zoom: 15, key: Date.now() });
          setNotice(null);
        },
        () => {
          if (!silent) setNotice(tMap("locationUnavailable"));
        },
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
      );
    },
    [tMap],
  );

  // If location was already allowed earlier, centre on the user without asking again.
  useEffect(() => {
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => {
        if (status.state === "granted") locate(true);
      })
      .catch(() => {});
  }, [locate]);

  const handleBounds = useCallback((next: Bbox, nextCenter: LngLat) => {
    setBbox(next);
    setCenter(nextCenter);
  }, []);

  const selectFromList = useCallback(
    (id: string) => {
      setSelectedId(id);
      const place = pins.find((p) => p.id === id);
      if (place) setFocus({ point: place, key: Date.now() });
    },
    [pins, setSelectedId],
  );

  const activeFilters = countActiveFilters(filters);
  const selected = selectedId ? detailQuery.data : undefined;

  // A place opened from a link (?place=…) may be outside the current view: go there once.
  const [focusedFromLink, setFocusedFromLink] = useState<string | null>(null);
  if (selected && focusedFromLink !== selected.id) {
    setFocusedFromLink(selected.id);
    if (!pins.some((p) => p.id === selected.id)) {
      setFocus((prev) => ({
        point: selected,
        zoom: 16,
        key: (prev?.key ?? 0) + 1,
      }));
    }
  }
  const selectedDistance =
    selected && userLocation
      ? distanceMeters(userLocation, selected)
      : undefined;

  return (
    // overflow-clip, not overflow-hidden: a hidden box can still be scrolled by
    // the browser (e.g. to show a focused button), which slid the whole map
    // screen up and left an empty band at the bottom.
    <div className="relative h-dvh overflow-clip">
      <h1 className="sr-only">{APP_NAME}</h1>

      {/* The map fills the whole screen; everything else floats on it. */}
      <div
        className="absolute inset-0"
        role="region"
        aria-label={tMap("label")}
      >
        {mapAvailable && mapStarted && (
          <PlaceMap
            label={tMap("label")}
            pins={pins}
            selectedId={selectedId}
            userLocation={userLocation}
            focus={focus}
            onSelect={setSelectedId}
            onBoundsChange={handleBounds}
            onUnavailable={() => setMapAvailable(false)}
          />
        )}

        {/* Main actions in the lower half, above the sheet (SPEC 8.2, 13). */}
        <div className="absolute end-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex flex-col items-end gap-3 md:end-4 md:bottom-8">
          <Button
            variant="outline"
            size="icon-lg"
            className="size-12 rounded-full bg-background shadow-md"
            onClick={() => locate(false)}
            aria-label={tMap("myLocation")}
            title={tMap("myLocation")}
          >
            <LocateFixed aria-hidden="true" />
          </Button>
          <Link
            href="/add"
            className={cn(
              buttonVariants(),
              "h-12 rounded-full ps-4 pe-5 text-base shadow-lg",
            )}
          >
            <Plus aria-hidden="true" />
            {tAdd("title")}
          </Link>
        </div>
      </div>

      {/* End corner: the account. */}
      <div className="absolute end-3 top-3 z-20 flex flex-col-reverse items-end gap-2.5 md:end-4 md:top-4 md:flex-row md:items-center md:gap-2">
        <AccountButton className="size-12" />
      </div>

      {/* Start column: search pill, quick filters, notices and, on larger
          screens, the floating list/card panel. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2.5 p-3 md:inset-x-auto md:start-0 md:bottom-0 md:w-[30rem] md:p-4">
        <div className="pointer-events-auto relative me-15 flex h-12 shrink-0 items-center rounded-full bg-background p-0.5 shadow-md ring-1 ring-black/5 md:me-0">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={tMenu("open")}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-controls="app-menu"
            className="flex h-11 shrink-0 items-center gap-2 rounded-full ps-3 pe-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:pe-3"
          >
            <LogoMark className="size-7" />
            <Wordmark className="hidden text-xl md:inline" />
          </button>
          <span
            aria-hidden="true"
            className="me-1 hidden h-6 w-px bg-border md:block"
          />
          <SearchBox
            embedded
            onSelectPlace={(id, point) => {
              setSelectedId(id);
              setFocus({ point, zoom: 16, key: Date.now() });
            }}
            onSelectAddress={(point) =>
              setFocus({ point, zoom: 17, key: Date.now() })
            }
          />
        </div>

        <QuickFilters
          filters={filters}
          onOpenAll={() => setFiltersOpen(true)}
          className="pointer-events-auto shrink-0 self-start md:absolute md:start-full md:top-[1.125rem]"
        >
          {/* Larger screens: the list opens from a chip, no panel stays on the map. */}
          <button
            type="button"
            aria-expanded={sheetExpanded}
            aria-controls="place-list"
            onClick={() => {
              setSelectedId(null);
              setSheetExpanded((v) => (selectedId ? true : !v));
            }}
            className={cn(
              chipClass,
              "hidden md:inline-flex",
              sheetExpanded && !selectedId ? chipOn : chipOff,
            )}
          >
            <List aria-hidden="true" className="size-4" />
            {tList("title")}
            <span className="text-muted-foreground tabular-nums">
              {pinsQuery.isPending ? "…" : pins.length}
            </span>
          </button>
        </QuickFilters>

        <OfflineBanner className="self-start" />
        <InstallPrompt />
        {notice && (
          <div
            role="status"
            className="pointer-events-auto flex items-center justify-between gap-2 rounded-xl bg-background px-4 py-2 text-sm shadow-md"
          >
            <span>{notice}</span>
            <Button
              variant="ghost"
              size="icon-lg"
              className="size-11 shrink-0"
              onClick={() => setNotice(null)}
              aria-label={tMap("dismiss")}
            >
              <X />
            </Button>
          </div>
        )}
        {pins.length >= MAX_PINS && (
          <p
            role="status"
            className="self-center rounded-full bg-background px-4 py-2 text-sm shadow-md"
          >
            {tMap("tooMany")}
          </p>
        )}

        {/* Bottom sheet on phones, floating panel under the search on larger screens */}
        <aside
          className={cn(
            "pointer-events-auto fixed inset-x-0 bottom-0 flex flex-col rounded-t-3xl bg-background shadow-[0_-6px_24px_rgba(15,40,38,0.14)]",
            "pb-[env(safe-area-inset-bottom)]",
            selectedId ? "max-h-[85dvh]" : "max-h-[70dvh]",
            "md:static md:max-h-none md:min-h-0 md:overflow-clip md:rounded-3xl md:pb-0 md:shadow-md md:ring-1 md:ring-black/5",
            !selectedId && !sheetExpanded && "md:hidden",
          )}
        >
          {selectedId ? (
            <div className="min-h-0 overflow-y-auto px-4 pt-4 pb-6">
              {detailQuery.isPending && (
                <p className="text-sm text-muted-foreground">
                  {tDetail("loading")}
                </p>
              )}
              {detailQuery.isError && (
                <p className="text-sm">{tDetail("error")}</p>
              )}
              {detailQuery.isSuccess && !selected && (
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm">{tDetail("notFound")}</p>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    className="size-11"
                    onClick={() => setSelectedId(null)}
                    aria-label={tDetail("backToMap")}
                  >
                    <X />
                  </Button>
                </div>
              )}
              {selected && (
                <PlaceCard
                  place={selected}
                  distanceM={selectedDistance}
                  variant="sheet"
                  onClose={() => setSelectedId(null)}
                />
              )}
            </div>
          ) : (
            <>
              <button
                type="button"
                className="flex min-h-14 w-full shrink-0 flex-col items-center gap-1.5 rounded-t-3xl px-5 pt-2 pb-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
                aria-expanded={sheetExpanded}
                aria-controls="place-list"
                onClick={() => setSheetExpanded((v) => !v)}
              >
                <span
                  aria-hidden="true"
                  className="h-1 w-10 rounded-full bg-muted-foreground/30"
                />
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="font-semibold">{tList("title")}</span>
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    {pinsQuery.isPending
                      ? tMap("loading")
                      : tList("count", { count: pins.length })}
                    {sheetExpanded ? (
                      <ChevronDown aria-hidden="true" className="size-4" />
                    ) : (
                      <ChevronUp aria-hidden="true" className="size-4" />
                    )}
                    <span className="sr-only">
                      {sheetExpanded ? tList("collapse") : tList("expand")}
                    </span>
                  </span>
                </span>
              </button>
              <div
                id="place-list"
                className={cn(
                  "min-h-0 flex-1 overflow-y-auto border-t md:border-t-0",
                  !sheetExpanded && "hidden",
                )}
              >
                {pinsQuery.isError ? (
                  <p className="px-4 py-6 text-center text-sm">
                    {tMap("error")}
                  </p>
                ) : pinsQuery.isPending ? null : (
                  <PlaceList
                    places={listed}
                    onSelect={selectFromList}
                    filtered={activeFilters > 0}
                  />
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      <AppMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
      <FiltersDialog
        open={filtersOpen}
        filters={filters}
        onChange={setFilters}
        onClose={() => setFiltersOpen(false)}
      />
    </div>
  );
}
