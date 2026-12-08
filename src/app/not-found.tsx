import { NotFoundOrPlace } from "@/components/not-found-or-place";
import { routing } from "@/i18n/routing";
import { inter } from "@/lib/fonts";

// Runs before the first paint: on a place URL, hide the "not found" text until
// React has rendered the place (SPEC 2.1, phase 1 leftover). Same pattern as
// matchPlacePathname in src/lib/places/api.ts.
const PLACE_URL_PATTERN = `^/(${routing.locales.join("|")})/place/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-[^/]*)?(/edit)?/?$`;
const PLACE_URL_SCRIPT = `if (new RegExp(${JSON.stringify(PLACE_URL_PATTERN)}, "i").test(location.pathname)) document.documentElement.dataset.placeRoute = "";`;

// Exported as out/404.html. Cloudflare Pages serves it for every unknown URL,
// including /{locale}/place/{id}-{slug} pages added after the last build (SPEC 2.1).
export default function NotFound() {
  return (
    <html
      lang={routing.defaultLocale}
      className={`${inter.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PLACE_URL_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <NotFoundOrPlace />
      </body>
    </html>
  );
}
