// Fetches shops and services from OpenStreetMap (Overpass API) and writes them
// as admin CSV files, to upload on the /admin screen (SPEC 14, Faz 8).
// Nothing is written to the database here: the admin screen shows a preview first.
//
//   pnpm import:osm                                   # one municipality: Itabira, BR
//   pnpm import:osm --city Ipoema --country BR
//   pnpm import:osm --all --country BR --bbox -19.71,-43.50,-19.50,-43.20
//   pnpm import:osm --from saved-overpass.json        # map a saved response, no network
//
// Data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { toCsv } from "../src/lib/import/csv.ts";
import {
  chunkRows,
  overpassCountryQuery,
  overpassQuery,
  overpassToRows,
  splitBbox,
  withMunicipalities,
  type Bbox,
  type OverpassElement,
  type OverpassOutput,
} from "../src/lib/import/osm.ts";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";

const { values } = parseArgs({
  options: {
    city: { type: "string", default: "Itabira" },
    country: { type: "string", default: "BR" },
    all: { type: "boolean", default: false },
    bbox: { type: "string" },
    out: { type: "string" },
    from: { type: "string" },
  },
});
const country = values.country.toUpperCase();
const bbox = values.bbox
  ? (values.bbox.split(",").map(Number) as Bbox)
  : undefined;
if (bbox && (bbox.length !== 4 || bbox.some(Number.isNaN))) {
  throw new Error("--bbox must be south,west,north,east");
}

const slugOf = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
const baseName = values.all
  ? `osm-${country.toLowerCase()}`
  : `osm-${slugOf(values.city)}`;

/** Overpass is a shared, free service: wait and retry when it is busy. */
async function overpass(query: string): Promise<OverpassOutput[]> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(OVERPASS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Em-Itabira-import/1.0",
      },
      body: new URLSearchParams({ data: query }),
    }).catch((error: unknown) => {
      console.log(`  network error: ${String(error)}`);
      return null;
    });
    if (response?.ok) {
      return ((await response.json()) as { elements: OverpassOutput[] })
        .elements;
    }
    if (attempt >= 5) {
      throw new Error(
        `Overpass did not answer (${response?.status}). Try again later.`,
      );
    }
    const wait = 30 * 2 ** attempt;
    console.log(
      `  Overpass busy (${response?.status ?? "no answer"}), retrying in ${wait}s…`,
    );
    await sleep(wait * 1000);
  }
}

async function load() {
  if (values.from) {
    const saved = JSON.parse(await readFile(values.from, "utf8")) as {
      elements: OverpassOutput[];
    };
    return values.all
      ? withMunicipalities(saved.elements)
      : { elements: saved.elements as OverpassElement[], cityByRef: undefined };
  }
  if (!values.all) {
    console.log(`Asking Overpass for ${values.city} (${country})…`);
    const elements = (await overpass(
      overpassQuery(values.city, country),
    )) as OverpassElement[];
    return { elements, cityByRef: undefined };
  }
  // A whole country in one query is too slow: ask tile by tile.
  const tiles = bbox ? splitBbox(bbox, 3, 3) : [undefined];
  const output: OverpassOutput[] = [];
  for (const [index, tile] of tiles.entries()) {
    console.log(
      `Asking Overpass for ${country}, part ${index + 1}/${tiles.length}…`,
    );
    output.push(...(await overpass(overpassCountryQuery(country, tile))));
  }
  return withMunicipalities(output);
}

const { elements, cityByRef } = await load();
const { rows, skipped } = overpassToRows(elements, {
  countryCode: country,
  city: values.all ? undefined : values.city,
  cityByRef,
  bbox,
});

const chunks = chunkRows(rows);
const files =
  chunks.length <= 1
    ? [values.out ?? `${baseName}.csv`]
    : chunks.map((_, i) => `${baseName}-${i + 1}.csv`);
for (const [i, file] of files.entries()) {
  await writeFile(file, toCsv(chunks[i] ?? []), "utf8");
  console.log(`${chunks[i]?.length ?? 0} places written to ${file}`);
}

const reasons = Object.groupBy(skipped, (s) => s.reason);
for (const [reason, list] of Object.entries(reasons)) {
  console.log(`  skipped ${list?.length ?? 0} (${reason})`);
}
const noCity = rows.filter((r) => !r.city).length;
if (noCity > 0) console.log(`  ${noCity} places without a city`);
if (rows.length === 0) {
  console.log(
    "No places found. Check the city name as written in OpenStreetMap.",
  );
}
console.log(
  "Next: upload the file(s) on the /admin screen (CSV import), one by one.",
);
