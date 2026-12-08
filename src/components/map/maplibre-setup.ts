import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import maplibrePkg from "maplibre-gl/package.json";

// MapLibre loads its worker from a file next to its own module, which bundlers move.
// scripts/copy-maplibre-worker.mjs copies it to public/vendor/ on dev and build.
setWorkerUrl(`/vendor/maplibre-gl-worker-${maplibrePkg.version}.mjs`);

export const MAP_STYLE =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL ??
  "https://tiles.openfreemap.org/styles/liberty";
