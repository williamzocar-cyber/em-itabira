"use client";

import { Download, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { deleteMyAccount, exportMyData } from "@/lib/places/community";
import { getSupabase } from "@/lib/supabase/client";

/** GDPR: data portability and account deletion (SPEC 8.6, 12). */
export function MyDataSection() {
  const t = useTranslations("ProfileData");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"download" | "delete" | null>(null);
  const [error, setError] = useState<"downloadError" | "deleteError" | null>(
    null,
  );

  async function download() {
    setBusy("download");
    setError(null);
    try {
      const data = await exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `em-itabira-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("downloadError");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    try {
      await deleteMyAccount();
      // The account no longer exists: drop the session on this device too.
      // The profile page then sees "signed out" and returns to the map.
      await getSupabase().auth.signOut({ scope: "local" });
    } catch {
      setError("deleteError");
      setBusy(null);
    }
  }

  return (
    <section className="flex flex-col gap-4 border-t pt-6">
      <h2 className="text-lg font-semibold">{t("title")}</h2>

      <div className="flex flex-col gap-1.5">
        <Button
          variant="outline"
          className="h-11 self-start px-4"
          onClick={download}
          disabled={busy !== null}
        >
          <Download aria-hidden="true" />
          {t("download")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("downloadHint")}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        {confirming ? (
          <div
            role="alertdialog"
            aria-labelledby="delete-confirm"
            className="flex flex-col gap-3 rounded-lg border border-destructive/40 p-3"
          >
            <p id="delete-confirm" className="text-sm font-medium">
              {t("deleteConfirm")}
            </p>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                className="h-11 flex-1"
                onClick={remove}
                disabled={busy !== null}
              >
                {busy === "delete" ? t("deleting") : t("deleteConfirmButton")}
              </Button>
              <Button
                variant="outline"
                className="h-11 flex-1"
                onClick={() => setConfirming(false)}
                disabled={busy !== null}
              >
                {t("cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="destructive"
            className="h-11 self-start px-4"
            onClick={() => setConfirming(true)}
          >
            <Trash2 aria-hidden="true" />
            {t("delete")}
          </Button>
        )}
        <p className="text-xs text-muted-foreground">{t("deleteHint")}</p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}
    </section>
  );
}
