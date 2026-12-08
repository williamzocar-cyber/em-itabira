"use client";

import {
  BadgeCheck,
  CircleHelp,
  Clock,
  TriangleAlert,
  Truck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { OpenState } from "@/lib/places/hours";
import type { PlaceCategory, PlaceStatus } from "@/lib/places/schema";
import { statusTone } from "@/lib/places/status";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./category-icon";
import { usePlaceFormat } from "./use-place-format";

function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "good" | "bad" | "warning";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5",
        tone === "neutral" && "border-transparent bg-muted text-foreground",
        tone === "good" && "border-primary/30 bg-primary/10 text-primary",
        tone === "bad" && "border-transparent bg-muted text-muted-foreground",
        tone === "warning" &&
          "border-orange-600/30 bg-orange-600/10 text-orange-700 dark:text-orange-400",
      )}
    >
      {children}
    </span>
  );
}

/**
 * The "no surprises" row at the top of a card (SPEC 8.4):
 * [Category] [Open – until 22:00] [Delivery ✓] [$$]
 */
export function PlaceBadges({
  category,
  openState,
  isOpen,
  delivery,
  faixaPreco,
}: {
  category: PlaceCategory;
  /** Full state with closing time (card). */
  openState?: OpenState;
  /** Simple flag from the list RPC when hours are not loaded. */
  isOpen?: boolean | null;
  delivery?: boolean;
  faixaPreco?: string | null;
}) {
  const tCat = useTranslations("Categories");
  const tCard = useTranslations("Card");
  const tOpen = useTranslations("Open");
  const { openState: formatOpenState } = usePlaceFormat();

  let openLabel: string | null = null;
  let openTone: "good" | "bad" = "bad";
  if (openState) {
    openLabel = formatOpenState(openState);
    openTone =
      openState.kind === "open" || openState.kind === "always" ? "good" : "bad";
  } else if (isOpen !== undefined) {
    openLabel = isOpen === null ? null : tOpen(isOpen ? "open" : "closed");
    openTone = isOpen ? "good" : "bad";
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge>
        <CategoryIcon category={category} />
        {tCat(category)}
      </Badge>
      {openLabel && (
        <Badge tone={openTone}>
          <Clock aria-hidden="true" />
          {openLabel}
        </Badge>
      )}
      {delivery && (
        <Badge tone="good">
          <Truck aria-hidden="true" />
          {tCard("delivery")}
        </Badge>
      )}
      {faixaPreco && (
        <Badge>{tCard("priceRange", { range: faixaPreco })}</Badge>
      )}
    </div>
  );
}

export function StatusLine({
  status,
  isStale,
  lastConfirmedAt,
}: {
  status: PlaceStatus;
  isStale: boolean;
  lastConfirmedAt?: string | null;
}) {
  const t = useTranslations("Status");
  const { format } = usePlaceFormat();
  const now = useNow();
  const tone = statusTone(status, isStale);

  let label: string;
  if (status === "verified" && lastConfirmedAt && !isStale && now) {
    label = t("verifiedAgo", {
      ago: format.relativeTime(new Date(lastConfirmedAt), now),
    });
  } else {
    label = t(status);
  }

  return (
    <div className="flex flex-col gap-1 text-sm">
      <p
        className={cn(
          "inline-flex items-center gap-1.5 font-medium [&_svg]:size-4",
          tone === "verified" && "text-primary",
          tone === "unverified" && "text-muted-foreground",
          tone === "warning" && "text-orange-700 dark:text-orange-400",
          tone === "closed" && "text-muted-foreground",
        )}
      >
        {status === "verified" ? (
          <BadgeCheck aria-hidden="true" />
        ) : status === "maybe_closed" ? (
          <TriangleAlert aria-hidden="true" />
        ) : (
          <CircleHelp aria-hidden="true" />
        )}
        {label}
      </p>
      {isStale && status !== "closed" && (
        <p className="inline-flex items-center gap-1.5 text-muted-foreground [&_svg]:size-4">
          <TriangleAlert aria-hidden="true" />
          {t("stale")}
        </p>
      )}
    </div>
  );
}
