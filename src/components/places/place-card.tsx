"use client";

import { ArrowUpRight, Navigation, Share2, Star, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { detectMapsPlatform, directionsUrl } from "@/lib/directions";
import { placePath } from "@/lib/places/api";
import { getOpenState, groupByWeekday, localClock } from "@/lib/places/hours";
import type { LocalizedText, PlaceDetail } from "@/lib/places/schema";
import { PhotoOrderControls } from "@/components/photos/photo-order";
import { publicPhotoUrl } from "@/lib/photos/upload";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { ModeratorTools } from "./moderator-tools";
import { PlaceActions } from "./place-actions";
import { PlaceBadges, StatusLine } from "./place-badges";
import { usePlaceFormat } from "./use-place-format";

function pickDirections(directions: LocalizedText, locale: string) {
  if (!directions) return null;
  const own = directions[locale as keyof NonNullable<LocalizedText>];
  if (own) return { text: own, translated: true };
  const fallback = Object.values(directions).find(Boolean);
  return fallback ? { text: fallback, translated: false } : null;
}

// navigator is only available in the browser; render the OSM link on the server.
const subscribeNoop = () => () => {};
function useMapsPlatform() {
  return useSyncExternalStore(
    subscribeNoop,
    () => detectMapsPlatform(navigator.userAgent),
    () => "osm" as const,
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function PlaceCard({
  place,
  distanceM,
  variant,
  onClose,
}: {
  place: PlaceDetail;
  distanceM?: number;
  variant: "sheet" | "page";
  onClose?: () => void;
}) {
  const t = useTranslations("Card");
  const tPhotos = useTranslations("Photos");
  const locale = useLocale();
  const { distance, weekdayName, format } = usePlaceFormat();
  const platform = useMapsPlatform();
  const [copied, setCopied] = useState(false);

  const now = useNow();
  const openState = now
    ? getOpenState(place.hours_type, place.hours, place.timezone, now)
    : undefined;
  const today = now ? localClock(now, place.timezone).weekday : -1;
  const days = groupByWeekday(place.hours);
  const access = pickDirections(place.directions, locale);
  const detailHref = `/${locale}${placePath(place)}`;
  const HeadingTag = variant === "page" ? "h1" : "h2";

  async function share() {
    const url = new URL(detailHref, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: place.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // The user closed the share sheet: nothing to do.
    }
  }

  const ratings = [
    { label: t("cleanliness"), value: place.avg_cleanliness },
    { label: t("accessibility"), value: place.avg_accessibility },
    { label: t("safety"), value: place.avg_safety },
  ];

  return (
    <article
      className="flex flex-col gap-5"
      aria-labelledby={`place-${place.id}`}
    >
      <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <HeadingTag
              id={`place-${place.id}`}
              className={cn(
                "font-semibold tracking-tight",
                variant === "page" ? "text-2xl" : "text-lg",
              )}
            >
              {place.name}
            </HeadingTag>
            {(place.address ||
              place.bairro ||
              place.city ||
              distanceM !== undefined) && (
              <p className="text-sm text-muted-foreground">
                {[place.address, place.bairro, place.city]
                  .filter(Boolean)
                  .join(", ")}
                {distanceM !== undefined && (
                  <>
                    {place.address || place.bairro || place.city ? " · " : ""}
                    <span className="tabular-nums">{distance(distanceM)}</span>
                  </>
                )}
              </p>
            )}
          </div>
          {onClose && (
            <Button
              variant="ghost"
              size="icon-lg"
              className="size-11 shrink-0"
              onClick={onClose}
              aria-label={t("close")}
            >
              <X />
            </Button>
          )}
        </div>
        <PlaceBadges
          category={place.category}
          openState={openState}
          delivery={place.delivery}
          faixaPreco={place.faixa_preco}
        />
        <StatusLine
          status={place.status}
          isStale={place.is_stale}
          lastConfirmedAt={place.last_confirmed_at}
        />
        {/* Moderators act right here, without searching the panel queues. */}
        <ModeratorTools place={place} />
      </header>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <a
          href={directionsUrl(place, platform, place.name)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants(), "h-11 px-4")}
        >
          <Navigation aria-hidden="true" />
          {t("directions")}
        </a>
        <Button variant="outline" className="h-11 px-4" onClick={share}>
          <Share2 aria-hidden="true" />
          {copied ? t("linkCopied") : t("share")}
        </Button>
        {variant === "sheet" && (
          <a
            href={detailHref}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "col-span-2 h-11 px-4",
            )}
          >
            {t("details")}
            <ArrowUpRight aria-hidden="true" />
          </a>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? t("linkCopied") : ""}
      </p>

      {(place.whatsapp ||
        place.telefone ||
        place.instagram ||
        place.website) && (
        <Section title={t("contact")}>
          <ul className="flex flex-col gap-1.5 text-sm">
            {place.whatsapp && (
              <li>
                <a
                  href={`https://wa.me/${place.whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {`${t("whatsapp")}: ${place.whatsapp}`}
                </a>
              </li>
            )}
            {place.telefone && (
              <li>
                <a
                  href={`tel:${place.telefone.replace(/\D/g, "")}`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {`${t("phone")}: ${place.telefone}`}
                </a>
              </li>
            )}
            {place.instagram && (
              <li>
                <a
                  href={`https://instagram.com/${place.instagram}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {`${t("instagram")}: @${place.instagram}`}
                </a>
              </li>
            )}
            {place.website && (
              <li>
                <a
                  href={
                    place.website.startsWith("http")
                      ? place.website
                      : `https://${place.website}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {t("website")}
                </a>
              </li>
            )}
          </ul>
        </Section>
      )}

      {place.photos.length > 0 && (
        <Section title={t("photos")}>
          <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1">
            {place.photos.map((photo, index) => (
              <div key={photo.id} className="shrink-0 snap-start">
                <a
                  href={publicPhotoUrl(photo.storage_path)}
                  target="_blank"
                  rel="noopener"
                >
                  <Image
                    src={publicPhotoUrl(photo.thumb_path ?? photo.storage_path)}
                    alt={tPhotos("alt", { name: place.name })}
                    width={photo.width ?? 400}
                    height={photo.height ?? 300}
                    className="h-40 w-auto rounded-lg object-cover"
                  />
                </a>
                <PhotoOrderControls
                  placeId={place.id}
                  photoId={photo.id}
                  isFirst={index === 0}
                  isLast={index === place.photos.length - 1}
                  isCover={photo.is_cover ?? false}
                />
              </div>
            ))}
          </div>
        </Section>
      )}

      {access && (
        <Section title={t("access")}>
          <p className="text-sm whitespace-pre-line">{access.text}</p>
          {!access.translated && (
            <p className="text-xs text-muted-foreground">
              {t("noTranslation")}
            </p>
          )}
        </Section>
      )}

      {place.hours_type === "custom" && (
        <Section title={t("hours")}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {days.map((ranges, weekday) => (
              <div
                key={weekday}
                className={cn(
                  "contents",
                  weekday === today &&
                    "[&>*]:font-semibold [&>*]:text-foreground",
                )}
              >
                <dt className="text-muted-foreground">
                  {weekdayName(weekday)}
                  {weekday === today && (
                    <span className="sr-only">{` (${t("today")})`}</span>
                  )}
                </dt>
                <dd className="text-muted-foreground tabular-nums">
                  {ranges.length === 0
                    ? t("closedDay")
                    : ranges.map((r) => `${r.opens}–${r.closes}`).join(", ")}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      <Section title={t("ratings")}>
        {place.rating_count === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noRatings")}</p>
        ) : (
          <>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
              {ratings.map(({ label, value }) => (
                <div key={label} className="contents">
                  <dt>{label}</dt>
                  <dd className="inline-flex items-center gap-1 tabular-nums">
                    <Star
                      aria-hidden="true"
                      className="size-4 fill-amber-400 text-amber-400"
                    />
                    <span className="sr-only">
                      {t("ratingValue", {
                        value: format.number(value ?? 0, {
                          maximumFractionDigits: 1,
                        }),
                      })}
                    </span>
                    <span aria-hidden="true">
                      {value === null
                        ? "–"
                        : format.number(value, { maximumFractionDigits: 1 })}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">
              {t("ratingCount", { count: place.rating_count })}
            </p>
          </>
        )}
      </Section>

      {/* Confirm, rate, edit, report (SPEC 8.4 item 7) */}
      <PlaceActions place={place} />

      {place.notes && (
        <Section title={t("notes")}>
          <p className="text-sm whitespace-pre-line">{place.notes}</p>
        </Section>
      )}

      <footer className="border-t pt-3 text-xs text-muted-foreground">
        {place.source === "osm" && place.osm_ref
          ? // ODbL attribution for places imported from OpenStreetMap (SPEC 16.2).
            t.rich("sourceOsm", {
              link: (chunks) => (
                <a
                  href={`https://www.openstreetmap.org/${place.osm_ref}`}
                  rel="noopener"
                  target="_blank"
                  className="underline underline-offset-2"
                >
                  {chunks}
                </a>
              ),
            })
          : t("addedBy", { name: place.created_by_name ?? t("volunteer") })}
        {" · "}
        {t("lastUpdate", {
          date: format.dateTime(new Date(place.updated_at), {
            dateStyle: "medium",
          }),
        })}
      </footer>
    </article>
  );
}
