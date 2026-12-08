"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  Home as HomeIcon,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Plus,
  Search,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountButton } from "@/components/auth/account-button";
import { LogoMark, Wordmark } from "@/components/brand/logo";
import { PlaceBadges } from "@/components/places/place-badges";
import { CategoryIcon } from "@/components/places/category-icon";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { APP_NAME, SOURCE_URL } from "@/lib/constants";
import { ITABIRA, type LngLat } from "@/lib/geo";
import {
  fetchNearbyPlaces,
  fetchPlaceDetail,
  placePath,
} from "@/lib/places/api";
import {
  CATEGORY_GROUPS,
  countByCategory,
  emptyCategories,
  fetchAllPins,
  groupCount,
  VERIFIED_CATEGORY_TOTAL,
  VERIFIED_PLACE_TOTAL,
} from "@/lib/places/home";
import { PLACE_CATEGORIES, type PlaceDetail } from "@/lib/places/schema";
import { cn } from "@/lib/utils";
import { SearchBox } from "./search-box";
import { usePlaceFormat } from "@/components/places/use-place-format";

// MapLibre needs the browser (WebGL), so it is never rendered at build time.
const PlaceMap = dynamic(
  () => import("@/components/map/place-map").then((m) => m.PlaceMap),
  {
    ssr: false,
  },
);

const NEARBY_LIMIT = 6;

/**
 * The landing page: search and categories first, the map as a compact
 * preview. The full map screen lives at /mapa and is unchanged.
 */
export function LandingScreen() {
  const t = useTranslations("Home");
  const tCat = useTranslations("Categories");
  const tMap = useTranslations("Map");
  const tAdd = useTranslations("Add");
  const tMenu = useTranslations("Menu");
  const tCard = useTranslations("Card");
  const locale = useLocale();
  const router = useRouter();
  const { distance } = usePlaceFormat();

  const [userLocation, setUserLocation] = useState<LngLat | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [allCategories, setAllCategories] = useState(false);
  const [mapAvailable, setMapAvailable] = useState(true);
  const searchRef = useRef<HTMLDivElement>(null);

  // MapLibre is the heaviest part of the app (~300 KB, WebGL setup). Start it
  // only after the screen around it has painted.
  const [mapStarted, setMapStarted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const idle = window.requestIdleCallback
        ? window.requestIdleCallback(() => setMapStarted(true), {
            timeout: 1500,
          })
        : window.setTimeout(() => setMapStarted(true), 200);
      return () => {
        if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
        window.clearTimeout(idle);
      };
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const locate = useCallback(
    (silent: boolean) => {
      if (!("geolocation" in navigator)) {
        if (!silent) setNotice(t("locationUnavailable"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          // Stays in this browser tab: never sent to the server.
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
          setNotice(null);
        },
        () => {
          if (!silent) setNotice(t("locationUnavailable"));
        },
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
      );
    },
    [t],
  );

  // If location was already allowed earlier, use it without asking again.
  useEffect(() => {
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => {
        if (status.state === "granted") locate(true);
      })
      .catch(() => {});
  }, [locate]);

  const pinsQuery = useQuery({
    queryKey: ["landing", "all-pins"],
    queryFn: fetchAllPins,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
  const pins = useMemo(() => pinsQuery.data ?? [], [pinsQuery.data]);
  const counts = useMemo(() => countByCategory(pins), [pins]);
  const placeTotal = pinsQuery.data ? pins.length : VERIFIED_PLACE_TOTAL;
  const empty = useMemo(() => emptyCategories(counts), [counts]);
  const allByCount = useMemo(
    () => [...PLACE_CATEGORIES].sort((a, b) => counts[b] - counts[a]),
    [counts],
  );

  const nearbyOrigin = userLocation ?? ITABIRA;
  const nearbyQuery = useQuery({
    queryKey: ["landing", "nearby", nearbyOrigin],
    queryFn: () => fetchNearbyPlaces(nearbyOrigin, 5000, 12),
    placeholderData: keepPreviousData,
    staleTime: 2 * 60_000,
  });
  // Open places first, then nearest.
  const nearby = useMemo(
    () =>
      [...(nearbyQuery.data ?? [])]
        .sort(
          (a, b) =>
            Number(b.is_open === true) - Number(a.is_open === true) ||
            a.distance_m - b.distance_m,
        )
        .slice(0, NEARBY_LIMIT),
    [nearbyQuery.data],
  );
  const nearbyIds = nearby.map((p) => p.id).join(",");
  const detailsQuery = useQuery({
    queryKey: ["landing", "nearby-details", nearbyIds],
    queryFn: async () => {
      const details = await Promise.all(
        nearby.map((p) => fetchPlaceDetail(p.id).catch(() => null)),
      );
      return new Map(
        details
          .filter((d): d is PlaceDetail => d !== null)
          .map((d) => [d.id, d]),
      );
    },
    enabled: nearby.length > 0,
    staleTime: 5 * 60_000,
  });
  const details = detailsQuery.data ?? new Map<string, PlaceDetail>();

  const goNearby = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setNotice(t("locationUnavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        router.push(
          `/mapa?lat=${position.coords.latitude}&lng=${position.coords.longitude}`,
        ),
      () => setNotice(t("locationUnavailable")),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, [router, t]);

  const focusSearch = useCallback(() => {
    searchRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    searchRef.current?.querySelector("input")?.focus({ preventScroll: true });
  }, []);

  const onBoundsChange = useCallback(() => {}, []);

  return (
    <div className="flex min-h-dvh flex-col pb-20 md:pb-0">
      <h1 className="sr-only">{APP_NAME}</h1>

      {/* Topo mínimo */}
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
          <Link
            href="/"
            aria-label={APP_NAME}
            className="flex shrink-0 items-center gap-2"
          >
            <LogoMark className="size-8" />
            <Wordmark className="text-xl" />
          </Link>
          <nav
            aria-label={tMenu("title")}
            className="hidden min-w-0 flex-1 items-center justify-center gap-1 md:flex"
          >
            <Link
              href="/"
              aria-current="page"
              className="rounded-full px-3 py-2 text-sm font-medium text-primary hover:bg-muted"
            >
              {t("navHome")}
            </Link>
            <Link
              href="/mapa"
              className="rounded-full px-3 py-2 text-sm hover:bg-muted"
            >
              {tMenu("map")}
            </Link>
            <a
              href="#categorias"
              className="rounded-full px-3 py-2 text-sm hover:bg-muted"
            >
              {t("navCategories")}
            </a>
            <a
              href="#perto"
              className="rounded-full px-3 py-2 text-sm hover:bg-muted"
            >
              {t("navNearby")}
            </a>
            <Link
              href="/about"
              className="rounded-full px-3 py-2 text-sm hover:bg-muted"
            >
              {tMenu("about")}
            </Link>
          </nav>
          <div className="ms-auto flex items-center gap-2 md:ms-0">
            <Link
              href="/add"
              className={cn(buttonVariants(), "h-10 rounded-full px-4")}
            >
              <Plus aria-hidden="true" />
              <span className="hidden sm:inline">{tAdd("title")}</span>
            </Link>
            <AccountButton className="size-10" />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-8 md:py-12">
        {/* Frase + busca */}
        <section className="flex flex-col items-center gap-5 text-center">
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-bold tracking-tight text-balance md:text-4xl">
              {t("tagline")}
            </h2>
            <p className="text-sm text-muted-foreground md:text-base">
              {t("placesCount", { count: placeTotal })}
              {" · "}
              {t("categoriesCount", { count: VERIFIED_CATEGORY_TOTAL })}
              {" · "}
              {t("directWhatsapp")}
            </p>
          </div>
          <div
            ref={searchRef}
            className="flex w-full max-w-2xl flex-col gap-2 sm:flex-row"
          >
            <div className="min-w-0 flex-1">
              <SearchBox
                onSelectPlace={(id) => router.push(`/mapa?place=${id}`)}
                onSelectAddress={(point) =>
                  router.push(`/mapa?lat=${point.lat}&lng=${point.lng}`)
                }
              />
            </div>
            <Button
              variant="outline"
              className="h-11 shrink-0 rounded-full px-4"
              onClick={goNearby}
            >
              <LocateFixed aria-hidden="true" />
              {t("nearbyMe")}
            </Button>
          </div>
          {notice && (
            <p role="status" className="text-sm text-muted-foreground">
              {notice}
            </p>
          )}
        </section>

        {/* Categorias */}
        <section id="categorias" className="flex scroll-mt-20 flex-col gap-4">
          <h2 className="text-xl font-semibold tracking-tight">
            {t("categoriesTitle")}
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {CATEGORY_GROUPS.map((group) => (
              <li key={group.key}>
                <Link
                  href={`/mapa?cat=${group.categories.join(",")}`}
                  className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-4 hover:bg-muted/60"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-5"
                  >
                    <CategoryIcon category={group.categories[0]} />
                  </span>
                  <span className="font-medium">
                    {t(group.key as "groupFood")}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {t("placesCount", {
                      count: groupCount(group, counts),
                    })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div>
            <Button
              variant="outline"
              className="h-11 rounded-full px-4"
              aria-expanded={allCategories}
              onClick={() => setAllCategories((v) => !v)}
            >
              {allCategories
                ? t("showFewerCategories")
                : t("showAllCategories")}
              <ChevronDown
                aria-hidden="true"
                className={cn(allCategories && "rotate-180")}
              />
            </Button>
          </div>
          {allCategories && (
            <ul className="divide-y divide-border rounded-2xl border">
              {allByCount.map((category) => {
                const count = counts[category];
                return (
                  <li key={category}>
                    {count === 0 ? (
                      <Link
                        href="/add"
                        className="flex w-full items-center gap-3 px-4 py-3 hover:bg-muted/60"
                      >
                        <CategoryIcon
                          category={category}
                          className="size-5 shrink-0 text-muted-foreground"
                        />
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {tCat(category)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                          <Plus aria-hidden="true" className="size-4" />
                          {t("beFirst")}
                        </span>
                      </Link>
                    ) : (
                      <Link
                        href={`/mapa?cat=${category}`}
                        className="flex w-full items-center gap-3 px-4 py-3 hover:bg-muted/60"
                      >
                        <CategoryIcon
                          category={category}
                          className="size-5 shrink-0 text-muted-foreground"
                        />
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {tCat(category)}
                        </span>
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {t("placesCount", { count })}
                        </span>
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {empty.length > 0 && !allCategories && (
            <p className="text-sm text-muted-foreground">
              {empty.map((c) => tCat(c)).join(" · ")}
              {" — "}
              {t("beFirst")}
            </p>
          )}
        </section>

        {/* Perto de você */}
        <section id="perto" className="flex scroll-mt-20 flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold tracking-tight">
              {t("nearbyTitle")}
            </h2>
            <Link
              href="/mapa?open=1"
              className="text-sm font-medium text-primary hover:underline"
            >
              {t("viewOpenNow")}
            </Link>
          </div>
          {nearbyQuery.isPending ? (
            <p className="text-sm text-muted-foreground">{tMap("loading")}</p>
          ) : nearbyQuery.isError ? (
            <p className="text-sm">{tMap("error")}</p>
          ) : nearby.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("nearbyEmpty")}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {nearby.map((place) => {
                const detail = details.get(place.id);
                const whatsapp = detail?.whatsapp;
                return (
                  <li
                    key={place.id}
                    className="flex flex-col gap-2 rounded-2xl border bg-card p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        href={`/${locale}${placePath(place)}`}
                        className="min-w-0 font-medium hover:underline"
                      >
                        {place.name}
                      </Link>
                      <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                        {distance(place.distance_m)}
                      </span>
                    </div>
                    <PlaceBadges
                      category={place.category}
                      isOpen={place.is_open}
                    />
                    {detail?.bairro && (
                      <p className="flex items-center gap-1 text-sm text-muted-foreground">
                        <MapPin
                          aria-hidden="true"
                          className="size-4 shrink-0"
                        />
                        {detail.bairro}
                      </p>
                    )}
                    {whatsapp && (
                      <a
                        href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          buttonVariants({ variant: "outline" }),
                          "mt-auto h-10 self-start px-4",
                        )}
                      >
                        <MessageCircle aria-hidden="true" />
                        {tCard("whatsapp")}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Mapa compacto */}
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold tracking-tight">
            {t("mapTitle")}
          </h2>
          <div className="relative h-80 overflow-hidden rounded-2xl border bg-muted md:h-[26rem]">
            {mapAvailable && mapStarted ? (
              <PlaceMap
                label={tMap("label")}
                pins={pins}
                selectedId={null}
                userLocation={userLocation}
                focus={null}
                onSelect={(id) => router.push(`/mapa?place=${id}`)}
                onBoundsChange={onBoundsChange}
                onUnavailable={() => setMapAvailable(false)}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
                <p className="text-sm text-muted-foreground">
                  {mapAvailable ? tMap("loading") : t("mapUnavailable")}
                </p>
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            <a
              href="https://openfreemap.org"
              rel="noopener"
              className="underline underline-offset-2"
            >
              {"OpenFreeMap"}
            </a>{" "}
            ·{" "}
            <a
              href="https://www.openstreetmap.org/copyright"
              rel="noopener"
              className="underline underline-offset-2"
            >
              {"© OpenStreetMap"}
            </a>
          </p>
          <div>
            <Link
              href="/mapa"
              className={cn(buttonVariants(), "h-11 rounded-full px-5")}
            >
              <MapIcon aria-hidden="true" />
              {t("openFullMap")}
            </Link>
          </div>
        </section>

        {/* Tem um comércio? */}
        <section className="flex flex-col gap-4 rounded-2xl bg-primary/10 p-6">
          <h2 className="text-xl font-semibold tracking-tight">
            {t("ctaTitle")}
          </h2>
          <ol className="flex flex-col gap-3">
            {([t("ctaStep1"), t("ctaStep2"), t("ctaStep3")] as const).map(
              (step, index) => (
                <li key={step} className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                  >
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ),
            )}
          </ol>
          <p className="text-sm text-muted-foreground">{t("ctaFree")}</p>
          <div>
            <Link
              href="/add"
              className={cn(buttonVariants(), "h-11 rounded-full px-5")}
            >
              <Plus aria-hidden="true" />
              {tAdd("title")}
            </Link>
          </div>
        </section>
      </main>

      {/* Rodapé curto */}
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground">
          <nav
            aria-label={tMenu("title")}
            className="flex flex-wrap gap-x-5 gap-y-2"
          >
            <Link href="/about" className="hover:underline">
              {tMenu("about")}
            </Link>
            <Link href="/guidelines" className="hover:underline">
              {tMenu("guidelines")}
            </Link>
            <Link href="/privacy" className="hover:underline">
              {tMenu("privacy")}
            </Link>
            <a
              href={SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              {t("footerSource")}
            </a>
          </nav>
          <p>{t("footerMadeWith")}</p>
        </div>
      </footer>

      {/* Barra inferior no celular */}
      <nav
        aria-label={tMenu("title")}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <Link
          href="/"
          aria-current="page"
          className="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium text-primary"
        >
          <HomeIcon aria-hidden="true" className="size-5" />
          {t("navHome")}
        </Link>
        <button
          type="button"
          onClick={focusSearch}
          className="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs"
        >
          <Search aria-hidden="true" className="size-5" />
          {t("searchNav")}
        </button>
        <Link
          href="/mapa"
          className="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs"
        >
          <MapIcon aria-hidden="true" className="size-5" />
          {tMenu("map")}
        </Link>
        <Link
          href="/add"
          className="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs"
        >
          <Plus aria-hidden="true" className="size-5" />
          {tAdd("title")}
        </Link>
      </nav>
    </div>
  );
}
