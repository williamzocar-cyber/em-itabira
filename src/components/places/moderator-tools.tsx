"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useProfile } from "@/lib/auth/auth-provider";
import {
  ModerationError,
  setPlaceStatus,
  type ModerationErrorKey,
} from "@/lib/moderation/api";
import type { PlaceDetail, PlaceStatus } from "@/lib/places/schema";

/**
 * Status buttons on the place card, for moderators and admins only (SPEC 8.7).
 * Works for every place, verified ones included, which the panel queues do not list.
 * The database checks the role again (set_place_status); this only hides the UI.
 */
export function ModeratorTools({ place }: { place: PlaceDetail }) {
  const t = useTranslations("PlaceModeration");
  const tMod = useTranslations("Moderation");
  const tStatus = useTranslations("Status");
  const tErr = useTranslations("ModerationErrors");
  const profile = useProfile();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"done" | ModerationErrorKey | null>(null);

  const role = profile.data?.role;
  if (role !== "moderator" && role !== "admin") return null;

  const current = place.status;
  const options: {
    status: PlaceStatus;
    label: string;
    variant: "default" | "outline" | "destructive";
  }[] =
    current === "hidden"
      ? [
          { status: "unverified", label: t("unhide"), variant: "default" },
          { status: "verified", label: tMod("verify"), variant: "outline" },
        ]
      : [
          {
            status: "verified",
            label: current === "maybe_closed" ? tMod("reopen") : tMod("verify"),
            variant: "default",
          },
          { status: "closed", label: tMod("markClosed"), variant: "outline" },
          { status: "hidden", label: tMod("hide"), variant: "destructive" },
        ];

  async function change(status: PlaceStatus) {
    if (status === "hidden" && !window.confirm(t("confirmHide"))) return;
    setBusy(true);
    setState(null);
    try {
      await setPlaceStatus(place.id, status);
      setState("done");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["place", place.id] }),
        queryClient.invalidateQueries({ queryKey: ["places"] }),
        queryClient.invalidateQueries({ queryKey: ["moderation"] }),
      ]);
    } catch (error) {
      setState(error instanceof ModerationError ? error.key : "generic");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby={`moderation-${place.id}`}
      className="flex flex-col gap-2 rounded-lg border border-dashed p-3"
    >
      <h3
        id={`moderation-${place.id}`}
        className="flex items-center gap-2 text-sm font-semibold"
      >
        <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
        {t("title")}
      </h3>
      <p className="text-xs text-muted-foreground">
        {t("current", { status: tStatus(current) })} · {t("onlyModerators")}
      </p>
      <div className="flex flex-wrap gap-2">
        {options
          .filter((o) => o.status !== current)
          .map((o) => (
            <Button
              key={o.status}
              variant={o.variant}
              className="h-11 px-4"
              disabled={busy}
              onClick={() => void change(o.status)}
            >
              {o.label}
            </Button>
          ))}
      </div>
      {state === "done" && (
        <p role="status" className="text-sm text-primary">
          {t("done")}
        </p>
      )}
      {state && state !== "done" && (
        <p role="alert" className="text-sm text-destructive">
          {tErr(state)}
        </p>
      )}
    </section>
  );
}
