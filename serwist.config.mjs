// Serwist CLI config: bundles src/sw/sw.ts into out/sw.js and injects the list of
// files to precache from the static export (SPEC 10).
/** @type {import("@serwist/cli").BuildOptions} */
const config = {
  swSrc: "src/sw/sw.ts",
  swDest: "out/sw.js",
  globDirectory: "out",
  // The app shell only. Place pages are cached when visited (they can be many).
  globPatterns: [
    "_next/static/**/*.{js,css,woff2}",
    "index.html",
    "404.html",
    "{fr,tr,en}.html",
    "{fr,tr,en}/{add,login,profile,moderation,admin,prayer-times,about,guidelines,privacy}.html",
    "{fr,tr,en}/place/new.html",
    "{fr,tr,en}/auth/callback.html",
    "icons/*.png",
    "icon.png",
    "icon.svg",
    "favicon.ico",
    "apple-icon.png",
    "manifest-*.webmanifest",
    "vendor/*.mjs",
  ],
  // Hashed Next.js files never change: no extra cache-busting query needed.
  dontCacheBustURLsMatching: /^_next\/static\//,
  maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
  esbuildOptions: {
    minify: true,
    target: "es2020",
    tsconfig: "src/sw/tsconfig.json",
  },
};

export default config;
