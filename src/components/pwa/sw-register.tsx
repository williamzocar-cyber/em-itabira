"use client";

import { useEffect } from "react";

/**
 * Registers the service worker built by Serwist (out/sw.js). Only in production
 * builds: during `pnpm dev` there is no sw.js and caching would hide code changes.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      // `pnpm dev` after `pnpm start` on the same address: remove the old worker,
      // otherwise it keeps serving the cached production pages.
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          registrations.forEach((r) => void r.unregister()),
        );
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // No service worker: the site still works, just not offline.
    });
  }, []);
  return null;
}
