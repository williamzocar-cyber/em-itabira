// Writes out/_headers: Cloudflare Pages security and cache headers (SPEC 12).
// Runs after `next build`, because the allowed hosts come from env variables
// (Supabase project URL, map style). scripts/serve-out.mjs applies the same
// file locally, so the e2e tests run under the real Content Security Policy.
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";

// Cloudflare sets real env variables; locally, read them like Next.js does.
for (const file of [
  ".env.production.local",
  ".env.local",
  ".env.production",
  ".env",
]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const origin = (url) => new URL(url).origin;
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
const mapStyle =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL ||
  "https://tiles.openfreemap.org/styles/liberty";

const supabaseOrigins = supabase
  ? [origin(supabase), origin(supabase).replace(/^http/, "ws")]
  : [];
const mapOrigin = origin(mapStyle);
const secure = !supabase || supabase.startsWith("https://");

const csp = [
  "default-src 'self'",
  // A static export cannot use nonces: Next.js needs its inline bootstrap scripts.
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${[...supabaseOrigins.slice(0, 1), mapOrigin].join(" ")}`,
  "font-src 'self' data:",
  `connect-src 'self' ${[...supabaseOrigins, mapOrigin, "https://nominatim.openstreetmap.org"].join(" ")}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(secure ? ["upgrade-insecure-requests"] : []),
].join("; ");

const permissions = [
  "geolocation=(self)",
  // Qibla compass (DeviceOrientationEvent).
  "accelerometer=(self)",
  "gyroscope=(self)",
  "magnetometer=(self)",
  "camera=()",
  "microphone=()",
  "payment=()",
  "usb=()",
  "browsing-topics=()",
].join(", ");

const headers = `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: ${permissions}
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin

/_next/static/*
  Cache-Control: public, max-age=31536000, immutable

/sw.js
  Cache-Control: no-cache
`;

await writeFile("out/_headers", headers);
console.log("Wrote out/_headers");
