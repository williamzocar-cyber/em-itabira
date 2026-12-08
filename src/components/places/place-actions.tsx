"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, Pencil, Star, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import {
  CommunityError,
  confirmPlace,
  myConfirmation,
  myRating,
  REPORT_REASONS,
  reportPlace,
  saveRating,
  type CommunityErrorKey,
  type Rating,
  type ReportReason,
} from "@/lib/places/community";
import type { PlaceDetail } from "@/lib/places/schema";
import { cn } from "@/lib/utils";
import { PhotoUploader } from "@/components/photos/photo-uploader";
import { enqueue } from "@/lib/offline/queue";
import { PendingSuggestions } from "./pending-suggestions";

const errorKey = (error: unknown): CommunityErrorKey =>
  error instanceof CommunityError ? error.key : "generic";

function ErrorLine({ error }: { error: CommunityErrorKey | null }) {
  const t = useTranslations("CommunityErrors");
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {t(error)}
    </p>
  );
}

/** "Still valid / No longer valid" (SPEC 6.4): always visible on the card. */
function ConfirmBox({ place, userId }: { place: PlaceDetail; userId: string }) {
  const t = useTranslations("Community");
  const queryClient = useQueryClient();
  const mine = useQuery({
    queryKey: ["my-confirmation", place.id, userId],
    queryFn: () => myConfirmation(place.id),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CommunityErrorKey | null>(null);
  const [justVoted, setJustVoted] = useState<boolean | null>(null);
  const [queued, setQueued] = useState(false);
  const tOffline = useTranslations("Offline");

  async function vote(isStillValid: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (!navigator.onLine) throw new CommunityError("offline");
      await confirmPlace(place.id, isStillValid);
      setJustVoted(isStillValid);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["place", place.id] }),
        queryClient.invalidateQueries({ queryKey: ["places"] }),
        queryClient.invalidateQueries({
          queryKey: ["my-confirmation", place.id],
        }),
      ]);
    } catch (e) {
      if (errorKey(e) === "offline") {
        // Sent automatically once the connection is back (SPEC 10).
        await enqueue(userId, {
          kind: "confirm",
          placeId: place.id,
          isStillValid,
        });
        setQueued(true);
      } else {
        setError(errorKey(e));
      }
    } finally {
      setBusy(false);
    }
  }

  if (queued) {
    return (
      <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
        {tOffline("queuedVote")}
      </p>
    );
  }
  if (justVoted !== null) {
    return (
      <p
        role="status"
        className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary"
      >
        {justVoted ? t("thanksConfirm") : t("thanksNegative")}
      </p>
    );
  }
  if (mine.data) {
    return (
      <p className="text-sm text-muted-foreground">{t("confirmedRecently")}</p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{t("confirmTitle")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          className="h-11"
          disabled={busy || mine.isPending}
          onClick={() => vote(true)}
        >
          <ThumbsUp aria-hidden="true" className="text-primary" />
          {t("stillValid")}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          disabled={busy || mine.isPending}
          onClick={() => vote(false)}
        >
          <ThumbsDown aria-hidden="true" className="text-orange-600" />
          {t("noLongerValid")}
        </Button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

function StarInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const t = useTranslations("Community");
  return (
    <fieldset className="flex items-center justify-between gap-2">
      <legend className="float-start text-sm">{label}</legend>
      <div className="flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="flex size-11 cursor-pointer items-center justify-center rounded-md has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              className="sr-only"
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={`${label}: ${t("stars", { count: n })}`}
            />
            <Star
              aria-hidden="true"
              className={cn(
                "size-6",
                value !== null && n <= value
                  ? "fill-amber-400 text-amber-400"
                  : "text-muted-foreground",
              )}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function RatingForm({
  place,
  userId,
  onDone,
}: {
  place: PlaceDetail;
  userId: string;
  onDone: (queued: boolean) => void;
}) {
  const t = useTranslations("Community");
  const tCard = useTranslations("Card");
  const queryClient = useQueryClient();
  const existing = useQuery({
    queryKey: ["my-rating", place.id, userId],
    queryFn: () => myRating(place.id, userId),
  });
  const [draft, setDraft] = useState<Partial<Rating>>({});
  const [error, setError] = useState<CommunityErrorKey | "incomplete" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const current = { ...existing.data, ...draft };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!current.cleanliness || !current.accessibility || !current.safety) {
      setError("incomplete");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!navigator.onLine) throw new CommunityError("offline");
      await saveRating(place.id, userId, current as Rating);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["place", place.id] }),
        queryClient.invalidateQueries({ queryKey: ["my-rating", place.id] }),
      ]);
      onDone(false);
    } catch (e) {
      if (errorKey(e) === "offline") {
        await enqueue(userId, {
          kind: "rating",
          placeId: place.id,
          rating: current as Rating,
        });
        onDone(true);
        return;
      }
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-1 rounded-lg border p-3">
      <h3 className="text-sm font-semibold">{t("rateTitle")}</h3>
      <StarInput
        label={tCard("cleanliness")}
        value={current.cleanliness ?? null}
        onChange={(v) => setDraft((d) => ({ ...d, cleanliness: v }))}
      />
      <StarInput
        label={tCard("accessibility")}
        value={current.accessibility ?? null}
        onChange={(v) => setDraft((d) => ({ ...d, accessibility: v }))}
      />
      <StarInput
        label={tCard("safety")}
        value={current.safety ?? null}
        onChange={(v) => setDraft((d) => ({ ...d, safety: v }))}
      />
      {error === "incomplete" ? (
        <p role="alert" className="text-sm text-destructive">
          {t("ratingIncomplete")}
        </p>
      ) : (
        <ErrorLine error={error} />
      )}
      <div className="mt-2 flex gap-2">
        <Button type="submit" className="h-11 flex-1" disabled={busy}>
          {busy ? t("sending") : t("saveRating")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11"
          onClick={() => onDone(false)}
        >
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

function ReportDialog({
  place,
  open,
  onClose,
}: {
  place: PlaceDetail;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("Community");
  const ref = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<ReportReason>("closed_permanently");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<CommunityErrorKey | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await reportPlace(place.id, reason, details);
      setSent(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["place", place.id] }),
        queryClient.invalidateQueries({ queryKey: ["places"] }),
      ]);
    } catch (e) {
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={`report-title-${place.id}`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-0 mt-auto max-h-[90dvh] w-full max-w-none rounded-t-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40 md:m-auto md:max-w-md md:rounded-2xl"
    >
      <form onSubmit={send} className="flex flex-col gap-4 p-4">
        <div className="flex items-center justify-between">
          <h2 id={`report-title-${place.id}`} className="text-lg font-semibold">
            {t("reportTitle")}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="size-11"
            onClick={onClose}
            aria-label={t("cancel")}
          >
            <X />
          </Button>
        </div>
        {sent ? (
          <p role="status">{t("reportSent")}</p>
        ) : (
          <>
            <fieldset className="flex flex-col">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-muted/60"
                >
                  <input
                    type="radio"
                    name={`reason-${place.id}`}
                    className="size-5 accent-primary"
                    checked={reason === r}
                    onChange={() => setReason(r)}
                  />
                  <span className="text-sm">{t(`reasons.${r}`)}</span>
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t("reportDetails")}
              <textarea
                rows={3}
                maxLength={1000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="rounded-lg border border-input bg-background px-3 py-2 text-base font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </label>
            <ErrorLine error={error} />
            <Button type="submit" className="h-11" disabled={busy}>
              {busy ? t("sending") : t("sendReport")}
            </Button>
          </>
        )}
      </form>
    </dialog>
  );
}

/** Community actions under the place card (SPEC 8.4 item 7). */
export function PlaceActions({ place }: { place: PlaceDetail }) {
  const t = useTranslations("Community");
  const locale = useLocale();
  const { user, loading } = useAuth();
  const [rating, setRating] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [ratingSaved, setRatingSaved] = useState<"saved" | "queued" | null>(
    null,
  );
  const tOffline = useTranslations("Offline");

  if (loading) return null;
  if (!user) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border p-3">
        <p className="text-sm">{t("signInToHelp")}</p>
        <Link
          href={{
            pathname: "/login",
            query: { next: `/place/${place.id}-${place.slug}` },
          }}
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-11 self-start px-4",
          )}
        >
          {t("confirmTitle")}
        </Link>
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-3" aria-label={t("confirmTitle")}>
      <ConfirmBox place={place} userId={user.id} />
      {rating ? (
        <RatingForm
          place={place}
          userId={user.id}
          onDone={(queued) => {
            setRating(false);
            setRatingSaved(queued ? "queued" : "saved");
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11 px-4"
            onClick={() => {
              setRating(true);
              setRatingSaved(null);
            }}
          >
            <Star aria-hidden="true" />
            {t("rate")}
          </Button>
          <a
            href={`/${locale}/place/${place.id}/edit`}
            className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
          >
            <Pencil aria-hidden="true" />
            {t("edit")}
          </a>
          <Button
            variant="outline"
            className="h-11 px-4"
            onClick={() => setReporting(true)}
            aria-haspopup="dialog"
          >
            <Flag aria-hidden="true" />
            {t("report")}
          </Button>
        </div>
      )}
      <PhotoUploader placeId={place.id} userId={user.id} />
      {ratingSaved && !rating && (
        <p role="status" className="text-sm text-primary">
          {ratingSaved === "queued"
            ? tOffline("queuedRating")
            : t("ratingSaved")}
        </p>
      )}
      <PendingSuggestions place={place} />
      <ReportDialog
        place={place}
        open={reporting}
        onClose={() => setReporting(false)}
      />
    </section>
  );
}
