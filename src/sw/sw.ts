/// <reference lib="webworker" />
// Service worker (SPEC 10). Built by `serwist build serwist.config.mjs` after `next build`.
//
// - App shell (HTML pages, JS, CSS, fonts, icons): precached, served cache-first.
// - Place data: kept in IndexedDB by the app itself (src/lib/offline), because
//   Supabase RPC calls are POST requests, which the Cache API cannot store.
// - Approved photos: cache-first, at most 200 files.
// - Map tiles, style, fonts: stale-while-revalidate, at most ~2,000 entries.
// - Any other page while offline: the precached 404.html, which can render place
//   pages from IndexedDB (same fallback as on Cloudflare Pages).
import {
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  Serwist,
  StaleWhileRevalidate,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: { cleanURLs: true, directoryIndex: "index.html" },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      matcher: ({ url }) =>
        url.pathname.includes("/storage/v1/object/public/photos-public/"),
      handler: new CacheFirst({
        cacheName: "em-itabira-photos",
        plugins: [
          new ExpirationPlugin({
            maxEntries: 200,
            maxAgeSeconds: 60 * 60 * 24 * 60,
            purgeOnQuotaError: true,
          }),
        ],
      }),
    },
    {
      matcher: ({ url }) => url.hostname === "tiles.openfreemap.org",
      handler: new StaleWhileRevalidate({
        cacheName: "em-itabira-map",
        plugins: [
          new ExpirationPlugin({ maxEntries: 2000, purgeOnQuotaError: true }),
        ],
      }),
    },
    {
      // Pages that are not precached (e.g. place pages): network first, then cache.
      matcher: ({ request, sameOrigin }) =>
        sameOrigin && request.mode === "navigate",
      handler: new NetworkFirst({
        cacheName: "em-itabira-pages",
        networkTimeoutSeconds: 4,
        plugins: [
          new ExpirationPlugin({ maxEntries: 100, purgeOnQuotaError: true }),
        ],
      }),
    },
    {
      // Next.js page data for client-side navigation (*.txt next to each page).
      matcher: ({ url, sameOrigin }) =>
        sameOrigin && url.pathname.endsWith(".txt"),
      handler: new NetworkFirst({
        cacheName: "em-itabira-page-data",
        networkTimeoutSeconds: 4,
        plugins: [
          new ExpirationPlugin({ maxEntries: 200, purgeOnQuotaError: true }),
        ],
      }),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: "/404.html",
        matcher: ({ request }) => request.mode === "navigate",
      },
    ],
  },
});

serwist.addEventListeners();
