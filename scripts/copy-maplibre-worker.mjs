// MapLibre 6 loads its Web Worker from a file next to its own module. Bundlers move
// that module, so we copy the worker to public/ and point MapLibre at it
// (see src/components/map/place-map.tsx). Runs before `dev` and `build`.
import { copyFile, mkdir, readFile } from "node:fs/promises";

const pkg = JSON.parse(
  await readFile("node_modules/maplibre-gl/package.json", "utf8"),
);
await mkdir("public/vendor", { recursive: true });
await copyFile(
  "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs",
  `public/vendor/maplibre-gl-worker-${pkg.version}.mjs`,
);
console.log(`Copied MapLibre ${pkg.version} worker to public/vendor/`);
