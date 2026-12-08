"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useProfile } from "@/lib/auth/auth-provider";
import { movePhoto, setCoverPhoto } from "@/lib/moderation/api";
import { cn } from "@/lib/utils";

/**
 * Moderator controls under a gallery photo: earlier / later / cover (SPEC 7).
 * Buttons instead of drag-and-drop: easier with one thumb and with a screen reader.
 * The database still checks that the moderator works in this place's region.
 */
export function PhotoOrderControls({
  placeId,
  photoId,
  isFirst,
  isLast,
  isCover,
}: {
  placeId: string;
  photoId: string;
  isFirst: boolean;
  isLast: boolean;
  isCover: boolean;
}) {
  const t = useTranslations("Photos");
  const profile = useProfile();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  if (profile.data?.role !== "moderator" && profile.data?.role !== "admin")
    return null;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["place", placeId] });
    } catch {
      // Not allowed outside the moderator's region: nothing changes.
    } finally {
      setBusy(false);
    }
  }

  const buttonClass =
    "bg-background/90 flex size-11 items-center justify-center rounded-full border shadow disabled:opacity-40";

  return (
    <div className="mt-1 flex justify-center gap-1">
      <button
        type="button"
        className={buttonClass}
        disabled={busy || isFirst}
        aria-label={t("moveEarlier")}
        title={t("moveEarlier")}
        onClick={() => run(() => movePhoto(photoId, -1))}
      >
        <ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
      </button>
      <button
        type="button"
        className={cn(buttonClass, isCover && "border-amber-400")}
        disabled={busy || isCover}
        aria-label={isCover ? t("isCover") : t("makeCover")}
        aria-pressed={isCover}
        title={isCover ? t("isCover") : t("makeCover")}
        onClick={() => run(() => setCoverPhoto(photoId))}
      >
        <Star
          aria-hidden="true"
          className={cn("size-5", isCover && "fill-amber-400 text-amber-400")}
        />
      </button>
      <button
        type="button"
        className={buttonClass}
        disabled={busy || isLast}
        aria-label={t("moveLater")}
        title={t("moveLater")}
        onClick={() => run(() => movePhoto(photoId, 1))}
      >
        <ChevronRight aria-hidden="true" className="size-5 rtl:rotate-180" />
      </button>
    </div>
  );
}
