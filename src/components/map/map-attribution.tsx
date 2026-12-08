import { cn } from "@/lib/utils";

const linkClass = "underline-offset-2 hover:underline";

// Names of the data sources: proper nouns, not translated (only "Data from" is).
const SOURCES = {
  openFreeMap: "OpenFreeMap",
  openMapTiles: "© OpenMapTiles",
  openStreetMap: "OpenStreetMap",
};

/**
 * Map credits required by OpenFreeMap / OpenMapTiles / OpenStreetMap (ODbL),
 * the same text and links as the tile source's own attribution.
 * Drawn by us instead of MapLibre's control so it is part of the first paint
 * (it was the page's largest text and arrived only with the map) and stays
 * visible above the bottom sheet on phones. Rendered once by the home page,
 * outside the static shell → live screen swap, so it is never replaced.
 */
export function MapAttribution({
  dataFrom,
  className,
}: {
  dataFrom: string;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "pointer-events-auto rounded-md bg-background/80 px-1.5 py-0.5 text-[11px] leading-4 text-foreground/80",
        className,
      )}
    >
      <a href="https://openfreemap.org" rel="noopener" className={linkClass}>
        {SOURCES.openFreeMap}
      </a>{" "}
      <a
        href="https://www.openmaptiles.org/"
        rel="noopener"
        className={linkClass}
      >
        {SOURCES.openMapTiles}
      </a>{" "}
      {dataFrom}{" "}
      <a
        href="https://www.openstreetmap.org/copyright"
        rel="noopener"
        className={linkClass}
      >
        {SOURCES.openStreetMap}
      </a>
    </p>
  );
}

/**
 * Position on the map screen. Phones: above the bottom sheet, left of the
 * "Add a place" button (wraps to two lines rather than slide under it).
 * Larger screens: the usual bottom corner.
 */
export const MAP_ATTRIBUTION_POSITION =
  "fixed start-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 max-w-[calc(100%-11.5rem)] md:start-auto md:end-2 md:bottom-2 md:max-w-none";
