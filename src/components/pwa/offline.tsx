"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CloudOff, RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import {
  listQueue,
  processQueue,
  queueEvents,
  type SyncResult,
} from "@/lib/offline/queue";
import { savedDataStore } from "@/lib/offline/store";
import { cn } from "@/lib/utils";

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/** true while the browser has a connection (true during the static build). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

// Waiting-items count and the last sync result, shared by the banner.
let pendingCount = 0;
let lastSync: SyncResult | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const syncStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  pending: () => pendingCount,
  last: () => lastSync,
};

/**
 * Sends waiting submissions when the app opens and when the connection comes back
 * (SPEC 10). Mounted once in the locale layout.
 */
export function OfflineSync() {
  const { user } = useAuth();
  const online = useOnline();
  const queryClient = useQueryClient();

  useEffect(() => {
    const refresh = () =>
      listQueue().then((items) => {
        pendingCount = items.length;
        emit();
      });
    void refresh();
    return queueEvents.subscribe(() => void refresh());
  }, []);

  useEffect(() => {
    if (!user || !online) return;
    let cancelled = false;
    processQueue(user.id).then(async (result) => {
      if (cancelled || (result.sent === 0 && result.refused.length === 0))
        return;
      lastSync = result;
      emit();
      await queryClient.invalidateQueries();
    });
    return () => {
      cancelled = true;
    };
  }, [user, online, queryClient]);

  return null;
}

/** "Offline – showing saved data (last updated: …)" (SPEC 10), plus waiting items. */
export function OfflineBanner({ className }: { className?: string }) {
  const t = useTranslations("Offline");
  const tAdd = useTranslations("AddErrors");
  const format = useFormatter();
  const online = useOnline();
  const savedAt = useSyncExternalStore(
    savedDataStore.subscribe,
    savedDataStore.get,
    () => null,
  );
  const pending = useSyncExternalStore(
    syncStore.subscribe,
    syncStore.pending,
    () => 0,
  );
  const synced = useSyncExternalStore(
    syncStore.subscribe,
    syncStore.last,
    () => null,
  );
  const [dismissedSync, setDismissedSync] = useState<SyncResult | null>(null);

  const showOffline = !online;
  const showSynced = online && synced !== null && synced !== dismissedSync;
  if (!showOffline && pending === 0 && !showSynced) return null;

  return (
    <div className={cn("pointer-events-auto flex flex-col gap-1", className)}>
      {showOffline && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-950 shadow-md dark:bg-amber-900 dark:text-amber-50"
        >
          <CloudOff aria-hidden="true" className="size-4 shrink-0" />
          {savedAt
            ? t("banner", {
                date: format.dateTime(new Date(savedAt), {
                  dateStyle: "short",
                  timeStyle: "short",
                }),
              })
            : t("bannerNoData")}
        </p>
      )}
      {pending > 0 && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl bg-background/95 px-3 py-2 text-sm shadow-md"
        >
          <RefreshCw aria-hidden="true" className="size-4 shrink-0" />
          {t("pending", { count: pending })}
        </p>
      )}
      {showSynced && synced && (
        <button
          type="button"
          onClick={() => setDismissedSync(synced)}
          className="rounded-xl bg-background/95 px-3 py-2 text-start text-sm shadow-md"
        >
          {synced.sent > 0 && (
            <span className="block text-primary">
              {t("synced", { count: synced.sent })}
            </span>
          )}
          {synced.refused.map((key, i) => (
            <span key={i} className="block text-destructive">
              {t("syncFailed", {
                reason: (tAdd as (k: string) => string)(
                  [
                    "rate_limited",
                    "contains_link",
                    "muted",
                    "private_home_not_confirmed",
                    "invalid_location",
                    "not_authenticated",
                  ].includes(key)
                    ? key
                    : "generic",
                ),
              })}
            </span>
          ))}
        </button>
      )}
    </div>
  );
}
