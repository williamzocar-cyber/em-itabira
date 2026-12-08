"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { CsvImport } from "./csv-import";
import {
  AdminError,
  fetchModerators,
  setModerator,
  type AdminErrorKey,
} from "@/lib/admin/api";
import { useAuth, useProfile } from "@/lib/auth/auth-provider";

/** Admin screen (SPEC 3, 8.1): moderators, and bulk import of places (SPEC 14, Faz 8). */
export function AdminScreen() {
  const t = useTranslations("Admin");
  const tErr = useTranslations("AdminErrors");
  const { user, loading } = useAuth();
  const profile = useProfile();
  const isAdmin = profile.data?.role === "admin";
  const queryClient = useQueryClient();
  const emailId = useId();
  const hintId = useId();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"done" | AdminErrorKey | null>(null);
  const moderators = useQuery({
    queryKey: ["admin", "moderators"],
    queryFn: fetchModerators,
    enabled: isAdmin,
  });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setState(null);
    try {
      await action();
      setState("done");
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    } catch (error) {
      setState(error instanceof AdminError ? error.key : "generic");
    } finally {
      setBusy(false);
    }
  }

  if (loading || (user && profile.isPending)) {
    return (
      <PageShell title={t("title")}>
        <p className="text-muted-foreground">{t("loading")}</p>
      </PageShell>
    );
  }
  if (!user || !isAdmin) {
    return (
      <PageShell title={t("title")}>
        <p>{t("notAllowed")}</p>
      </PageShell>
    );
  }

  return (
    <PageShell title={t("title")}>
      <section aria-labelledby="moderators" className="flex flex-col gap-4">
        <h2 id="moderators" className="text-lg font-semibold">
          {t("moderators")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = email.trim();
            if (!value) return;
            void run(async () => {
              await setModerator(value, true);
              setEmail("");
            });
          }}
        >
          <label htmlFor={emailId} className="text-sm font-medium">
            {t("emailLabel")}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={emailId}
              type="email"
              required
              autoComplete="off"
              aria-describedby={hintId}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3"
            />
            <Button type="submit" className="h-11 px-4" disabled={busy}>
              {t("add")}
            </Button>
          </div>
          <p id={hintId} className="text-xs text-muted-foreground">
            {t("emailHint")}
          </p>
        </form>

        <div id="admin-status">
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
        </div>

        {moderators.isPending ? (
          <p className="text-muted-foreground">{t("loading")}</p>
        ) : moderators.isError ? (
          <p>{t("error")}</p>
        ) : moderators.data.length === 0 ? (
          <p>{t("empty")}</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border">
            {moderators.data.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      m.display_name,
                      t(`role.${m.role}`),
                      m.regions.length > 0
                        ? t("regions", { regions: m.regions.join(", ") })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {m.role === "moderator" && (
                  <Button
                    variant="outline"
                    className="h-11 px-3"
                    disabled={busy}
                    aria-label={t("removeLabel", { email: m.email })}
                    onClick={() => {
                      if (
                        !window.confirm(t("confirmRemove", { email: m.email }))
                      )
                        return;
                      void run(() => setModerator(m.email, false));
                    }}
                  >
                    {t("remove")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <CsvImport />
    </PageShell>
  );
}
