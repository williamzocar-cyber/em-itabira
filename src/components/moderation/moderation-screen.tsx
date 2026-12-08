"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { createContext, useContext, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { useChangeLines } from "@/components/places/pending-suggestions";
import { Button } from "@/components/ui/button";
import { useAuth, useProfile } from "@/lib/auth/auth-provider";
import {
  fetchCounts,
  fetchPhotos,
  fetchPlaces,
  fetchReports,
  fetchSuggestions,
  moderateSuggestion,
  MODERATION_TABS,
  ModerationError,
  muteUser,
  pendingPhotoUrl,
  resolveReport,
  reviewPhoto,
  revertRevision,
  setPlaceStatus,
  type ModerationErrorKey,
  type ModerationTab,
  type PhotoItem,
  type PlaceItem,
  type ReportItem,
  type SuggestionItem,
} from "@/lib/moderation/api";
import { PLACE_STATUSES, type PlaceStatus } from "@/lib/places/schema";
import { cn } from "@/lib/utils";

const EDITABLE_FIELDS = [
  "name",
  "category",
  "lng",
  "lat",
  "address",
  "bairro",
  "cep",
  "city",
  "whatsapp",
  "telefone",
  "instagram",
  "website",
  "delivery",
  "cnpj",
  "faixa_preco",
  "hours_type",
  "hours",
  "directions",
  "notes",
];

/** Panel-wide "done" message: the handled item leaves the queue, so it cannot show it. */
const AnnounceContext = createContext<() => void>(() => {});

/** Runs one moderator action, shows "done" or the error, then refreshes the queues. */
function useAction() {
  const queryClient = useQueryClient();
  const announceDone = useContext(AnnounceContext);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"done" | ModerationErrorKey | null>(null);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setState(null);
    try {
      await action();
      setState("done");
      announceDone();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["moderation"] }),
        queryClient.invalidateQueries({ queryKey: ["places"] }),
        queryClient.invalidateQueries({ queryKey: ["place"] }),
      ]);
    } catch (error) {
      setState(error instanceof ModerationError ? error.key : "generic");
    } finally {
      setBusy(false);
    }
  }
  return { busy, state, run };
}

function ActionState({ state }: { state: "done" | ModerationErrorKey | null }) {
  const t = useTranslations("Moderation");
  const tErr = useTranslations("ModerationErrors");
  if (!state) return null;
  return state === "done" ? (
    <p role="status" className="text-sm text-primary">
      {t("done")}
    </p>
  ) : (
    <p role="alert" className="text-sm text-destructive">
      {tErr(state)}
    </p>
  );
}

function ItemShell({
  item,
  children,
  onMute,
}: {
  item: {
    place_id: string;
    place_name: string;
    place_slug: string;
    author_id: string | null;
    author_name: string | null;
    created_at: string;
  };
  children: React.ReactNode;
  onMute?: () => void;
}) {
  const t = useTranslations("Moderation");
  const tCard = useTranslations("Card");
  const locale = useLocale();
  const format = useFormatter();
  return (
    <li className="flex flex-col gap-3 rounded-xl border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <a
            href={`/${locale}/place/${item.place_id}-${item.place_slug}`}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
          >
            <span className="truncate">{item.place_name}</span>
            <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only">{t("openPlace")}</span>
          </a>
          <p className="text-xs text-muted-foreground">
            {t("by", { name: item.author_name ?? tCard("volunteer") })}
            {" · "}
            {format.dateTime(new Date(item.created_at), {
              dateStyle: "medium",
            })}
          </p>
        </div>
        {onMute && item.author_id && (
          <Button
            variant="ghost"
            className="h-11 shrink-0 text-xs"
            onClick={onMute}
          >
            {t("mute")}
          </Button>
        )}
      </div>
      {children}
    </li>
  );
}

function PhotoRow({ item }: { item: PhotoItem }) {
  const t = useTranslations("Moderation");
  const { busy, state, run } = useAction();
  const [reason, setReason] = useState("");
  const url = useQuery({
    queryKey: ["moderation", "signed", item.thumb_path ?? item.storage_path],
    queryFn: () => pendingPhotoUrl(item.thumb_path ?? item.storage_path),
    staleTime: 5 * 60_000,
  });
  const full = useQuery({
    queryKey: ["moderation", "signed", item.storage_path],
    queryFn: () => pendingPhotoUrl(item.storage_path),
    staleTime: 5 * 60_000,
  });

  return (
    <ItemShell
      item={item}
      onMute={() =>
        item.author_id && run(() => muteUser(item.author_id as string))
      }
    >
      {url.data && (
        <a
          href={full.data ?? url.data}
          target="_blank"
          rel="noopener"
          className="self-start"
        >
          {/* Signed, short-lived URL of a private file: shown as-is. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url.data}
            alt={t("photoAlt", { name: item.place_name })}
            className="max-h-64 rounded-lg object-contain"
          />
        </a>
      )}
      <label className="flex flex-col gap-1 text-xs">
        {t("rejectReason")}
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          className="h-11 rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button
          className="h-11"
          disabled={busy}
          onClick={() => run(() => reviewPhoto(item.id, true))}
        >
          {t("approve")}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          disabled={busy}
          onClick={() => run(() => reviewPhoto(item.id, false, reason))}
        >
          {t("reject")}
        </Button>
      </div>
      <ActionState state={state} />
    </ItemShell>
  );
}

function StatusButtons({
  placeId,
  current,
}: {
  placeId: string;
  current: string;
}) {
  const t = useTranslations("Moderation");
  const { busy, state, run } = useAction();
  const options: {
    status: PlaceStatus;
    label: string;
    variant: "default" | "outline" | "destructive";
  }[] = [
    {
      status: "verified",
      label: current === "maybe_closed" ? t("reopen") : t("verify"),
      variant: "default",
    },
    { status: "closed", label: t("markClosed"), variant: "outline" },
    { status: "hidden", label: t("hide"), variant: "destructive" },
  ];
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {options
          .filter((o) => o.status !== current)
          .map((o) => (
            <Button
              key={o.status}
              variant={o.variant}
              className="h-11 px-4"
              disabled={busy}
              onClick={() => run(() => setPlaceStatus(placeId, o.status))}
            >
              {o.label}
            </Button>
          ))}
      </div>
      <ActionState state={state} />
    </>
  );
}

function ReportRow({ item }: { item: ReportItem }) {
  const t = useTranslations("Moderation");
  const tStatus = useTranslations("Status");
  const tReasons = useTranslations("Community.reasons");
  const { busy, state, run } = useAction();
  const status = (PLACE_STATUSES as readonly string[]).includes(
    item.place_status,
  )
    ? tStatus(item.place_status as PlaceStatus)
    : item.place_status;
  return (
    <ItemShell
      item={item}
      onMute={() =>
        item.author_id && run(() => muteUser(item.author_id as string))
      }
    >
      <p className="font-medium">{tReasons(item.reason as "other")}</p>
      {item.details && (
        <p className="text-sm whitespace-pre-line">{item.details}</p>
      )}
      <p className="text-xs text-muted-foreground">
        {t("placeStatus", { status })}
      </p>
      <StatusButtons placeId={item.place_id} current={item.place_status} />
      <div className="grid grid-cols-2 gap-2 border-t pt-3">
        <Button
          variant="outline"
          className="h-11"
          disabled={busy}
          onClick={() => run(() => resolveReport(item.id, true))}
        >
          {t("accept")}
        </Button>
        <Button
          variant="ghost"
          className="h-11"
          disabled={busy}
          onClick={() => run(() => resolveReport(item.id, false))}
        >
          {t("dismiss")}
        </Button>
      </div>
      <ActionState state={state} />
    </ItemShell>
  );
}

function SuggestionRow({ item }: { item: SuggestionItem }) {
  const t = useTranslations("Moderation");
  const describe = useChangeLines();
  const { busy, state, run } = useAction();

  if (item.kind === "suggestion") {
    return (
      <ItemShell
        item={item}
        onMute={() =>
          item.author_id && run(() => muteUser(item.author_id as string))
        }
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {describe(item.changes).map((line) => (
            <div key={line.label} className="contents">
              <dt className="text-muted-foreground">{line.label}</dt>
              <dd className="break-words">{line.value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid grid-cols-2 gap-2">
          <Button
            className="h-11"
            disabled={busy}
            onClick={() => run(() => moderateSuggestion(item.id, true))}
          >
            {t("approve")}
          </Button>
          <Button
            variant="outline"
            className="h-11"
            disabled={busy}
            onClick={() => run(() => moderateSuggestion(item.id, false))}
          >
            {t("reject")}
          </Button>
        </div>
        <ActionState state={state} />
      </ItemShell>
    );
  }

  // A direct edit already live: show what changed and offer one-click undo.
  const before = item.before ?? {};
  const after = item.after ?? {};
  const changedAfter = Object.fromEntries(
    EDITABLE_FIELDS.filter(
      (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
    ).map((k) => [k, after[k]]),
  );
  const changedBefore = Object.fromEntries(
    Object.keys(changedAfter).map((k) => [k, before[k]]),
  );
  return (
    <ItemShell item={item}>
      <p className="text-xs text-muted-foreground">
        {item.source === "trusted_edit"
          ? t("directEdit")
          : t("approvedSuggestion")}
      </p>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        {[
          { title: t("before"), lines: describe(changedBefore) },
          { title: t("after"), lines: describe(changedAfter) },
        ].map((column) => (
          <div key={column.title} className="rounded-lg bg-muted/50 p-2">
            <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase">
              {column.title}
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              {column.lines.map((line) => (
                <div key={line.label} className="contents">
                  <dt className="text-muted-foreground">{line.label}</dt>
                  <dd className="break-words">{line.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <Button
        variant="outline"
        className="h-11 self-start px-4"
        disabled={busy || state === "done"}
        onClick={() => run(() => revertRevision(item.id))}
      >
        {t("revert")}
      </Button>
      <ActionState state={state} />
    </ItemShell>
  );
}

function PlaceRow({ item }: { item: PlaceItem }) {
  const t = useTranslations("Moderation");
  const tCat = useTranslations("Categories");
  return (
    <ItemShell item={item}>
      <p className="text-sm text-muted-foreground">
        {tCat(item.category)}
        {item.city ? ` · ${item.city}` : ""}
        {" · "}
        {t("confirmations", { count: item.confirm_count })}
      </p>
      <StatusButtons placeId={item.id} current={item.status} />
    </ItemShell>
  );
}

function TabContent({ tab }: { tab: ModerationTab }) {
  const t = useTranslations("Moderation");
  const query = useQuery({
    queryKey: ["moderation", "queue", tab],
    queryFn: async (): Promise<
      | { tab: "photos"; items: PhotoItem[] }
      | { tab: "reports"; items: ReportItem[] }
      | { tab: "suggestions"; items: SuggestionItem[] }
      | { tab: "places"; items: PlaceItem[] }
    > => {
      if (tab === "photos") return { tab, items: await fetchPhotos() };
      if (tab === "reports") return { tab, items: await fetchReports() };
      if (tab === "suggestions")
        return { tab, items: await fetchSuggestions() };
      return { tab: "places", items: await fetchPlaces(tab) };
    },
  });

  if (query.isPending)
    return <p className="text-muted-foreground">{t("loading")}</p>;
  if (query.isError) return <p role="alert">{t("error")}</p>;
  const data = query.data;
  if (data.items.length === 0)
    return (
      <p className="py-6 text-center text-muted-foreground">{t("empty")}</p>
    );

  return (
    <ul className="flex flex-col gap-3">
      {data.tab === "photos" &&
        data.items.map((item) => <PhotoRow key={item.id} item={item} />)}
      {data.tab === "reports" &&
        data.items.map((item) => <ReportRow key={item.id} item={item} />)}
      {data.tab === "suggestions" &&
        data.items.map((item) => (
          <SuggestionRow key={`${item.kind}-${item.id}`} item={item} />
        ))}
      {data.tab === "places" &&
        data.items.map((item) => <PlaceRow key={item.id} item={item} />)}
    </ul>
  );
}

/** /{locale}/moderation (SPEC 8.7): tabbed queues, usable on a phone. */
export function ModerationScreen() {
  const t = useTranslations("Moderation");
  const { user, loading } = useAuth();
  const profile = useProfile();
  const [tab, setTab] = useState<ModerationTab>("photos");
  const [doneCount, setDoneCount] = useState(0);
  const isModerator =
    profile.data?.role === "moderator" || profile.data?.role === "admin";
  const counts = useQuery({
    queryKey: ["moderation", "counts"],
    queryFn: fetchCounts,
    enabled: isModerator,
  });

  if (loading || (user && profile.isPending)) {
    return (
      <PageShell title={t("title")}>
        <p className="text-muted-foreground">{t("loading")}</p>
      </PageShell>
    );
  }
  if (!user || !isModerator) {
    return (
      <PageShell title={t("title")}>
        <p>{t("notAllowed")}</p>
      </PageShell>
    );
  }

  return (
    <AnnounceContext.Provider value={() => setDoneCount((n) => n + 1)}>
      <PageShell title={t("title")}>
        <div
          role="tablist"
          aria-label={t("title")}
          className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1"
        >
          {MODERATION_TABS.map((name) => {
            const count = counts.data?.[name] ?? 0;
            return (
              <button
                key={name}
                role="tab"
                id={`tab-${name}`}
                aria-selected={tab === name}
                aria-controls={`panel-${name}`}
                onClick={() => setTab(name)}
                className={cn(
                  "flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm whitespace-nowrap",
                  tab === name
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "hover:bg-muted/60",
                )}
              >
                {t(`tabs.${name}`)}
                <span className="rounded-full bg-muted px-2 text-xs tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <p
          id="moderation-status"
          role="status"
          aria-live="polite"
          className="min-h-5 text-sm text-primary"
        >
          {doneCount > 0 ? t("done") : ""}
        </p>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          <TabContent tab={tab} />
        </div>
      </PageShell>
    </AnnounceContext.Provider>
  );
}
