// OpenStreetMap → admin CSV rows (SPEC 14, Faz 8). Data © OpenStreetMap contributors, ODbL.
// Used by scripts/import-osm.ts; relative imports only (Node runs the script directly).
import { MAX_IMPORT_ROWS, type ImportRow } from "./csv.ts";
import type { PlaceCategory } from "../places/schema.ts";

export type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

/** Raw Overpass output: places, each followed by the municipality it lies in. */
export type OverpassOutput =
  OverpassElement | { type: "area"; id: number; tags?: Record<string, string> };

/** [south, west, north, east] in degrees, as Overpass expects. */
export type Bbox = [number, number, number, number];

export type SkipReason =
  "no_location" | "private" | "not_commerce" | "no_name" | "out_of_area";

export type MapResult =
  { ok: true; row: ImportRow } | { ok: false; ref: string; reason: SkipReason };

/** Shops and services worth showing on a commerce map (Em Itabira taxonomy). */
const PLACES = [
  'nwr["shop"]',
  'nwr["amenity"~"^(restaurant|fast_food|cafe|pharmacy|clinic|doctors|dentist|hospital|bank|fuel|marketplace|veterinary)$"]',
  'nwr["craft"]',
  'nwr["tourism"~"^(hotel|guest_house|hostel)$"]',
  'nwr["leisure"="fitness_centre"]',
  'nwr["office"]',
].join("\n");

function countryArea(countryCode: string) {
  const country = countryCode.toUpperCase().replace(/[^A-Z]/g, "");
  return `area["ISO3166-1"="${country}"][admin_level=2]->.country;`;
}

/**
 * Shops and services inside one municipality (admin_level 8) of a country.
 * The country filter avoids towns of the same name elsewhere.
 */
export function overpassQuery(city: string, countryCode: string): string {
  const name = city.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return [
    "[out:json][timeout:120];",
    countryArea(countryCode),
    `rel(area.country)["boundary"="administrative"]["admin_level"="8"]["name"="${name}"];`,
    "map_to_area->.city;",
    ...PLACES.split("\n").map((s) => `${s}(area.city);`),
    "out center tags;",
  ].join("\n");
}

/**
 * Every place of a country (optionally inside a bbox), each followed by the
 * municipality (admin_level 8) it lies in, so the city field is right even when
 * the OSM object has no address.
 */
export function overpassCountryQuery(countryCode: string, bbox?: Bbox): string {
  const box = bbox ? `(${bbox.join(",")})` : "";
  const selectors = PLACES.split("\n")
    .map((s) => `${s}(area.country)${box};`)
    .join("\n");
  return [
    "[out:json][timeout:900];",
    countryArea(countryCode),
    `(${selectors})->.all;`,
    "foreach.all->.e(",
    "  .e out center tags;",
    "  (node.e; node(w.e); way(r.e)->.rw; node(w.rw); node(r.e);)->.n;",
    "  .n is_in->.areas;",
    '  area.areas["boundary"="administrative"]["admin_level"="8"];',
    "  out tags;",
    ");",
  ].join("\n");
}

/** Splits a bbox into a grid, so each Overpass query stays short. */
export function splitBbox(
  [south, west, north, east]: Bbox,
  rows: number,
  cols: number,
): Bbox[] {
  const tiles: Bbox[] = [];
  const dLat = (north - south) / rows;
  const dLon = (east - west) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tiles.push([
        +(south + r * dLat).toFixed(6),
        +(west + c * dLon).toFixed(6),
        +(south + (r + 1) * dLat).toFixed(6),
        +(west + (c + 1) * dLon).toFixed(6),
      ]);
    }
  }
  return tiles;
}

/**
 * Reads the output of overpassCountryQuery: the places, and the municipality of
 * each (the first admin area after it). The same place can come twice when it
 * lies on a tile border; it is kept once.
 */
export function withMunicipalities(output: OverpassOutput[]) {
  const elements: OverpassElement[] = [];
  const cityByRef = new Map<string, string>();
  let current: string | null = null;
  for (const item of output) {
    if (item.type === "area") {
      const name = item.tags?.["name"];
      if (current && name && !cityByRef.has(current))
        cityByRef.set(current, name);
      continue;
    }
    current = `${item.type}/${item.id}`;
    if (!elements.some((e) => e.type === item.type && e.id === item.id))
      elements.push(item);
  }
  return { elements, cityByRef };
}

/**
 * OSM tags → Em Itabira category. null means "not a shop or service we show"
 * (the object is skipped). Unlisted shop values fall back to loja_geral.
 */
export function categoryFromTags(
  tags: Record<string, string>,
): PlaceCategory | null {
  const shop = tags["shop"];
  if (shop) {
    if (shop === "supermarket") return "mercado_supermercado";
    if (shop === "bakery") return "padaria";
    if (shop === "clothes") return "loja_roupas";
    if (shop === "hardware") return "construcao";
    if (shop === "car_repair" || shop === "tyres" || shop === "car_parts")
      return "oficina_mecanica";
    if (shop === "pet") return "pet";
    if (shop === "beauty") return "salao_beleza";
    return "loja_geral";
  }
  const amenity = tags["amenity"];
  if (amenity) {
    if (amenity === "restaurant") return "restaurante";
    if (amenity === "fast_food" || amenity === "cafe") return "lanchonete";
    if (amenity === "pharmacy") return "farmacia";
    if (
      amenity === "clinic" ||
      amenity === "doctors" ||
      amenity === "dentist" ||
      amenity === "hospital"
    )
      return "clinica_saude";
    if (amenity === "veterinary") return "pet";
    if (amenity === "bank") return "banco";
    if (amenity === "marketplace") return "mercado_supermercado";
    if (amenity === "fuel") return "outro";
    return null;
  }
  const tourism = tags["tourism"];
  if (tourism) {
    if (
      tourism === "hotel" ||
      tourism === "guest_house" ||
      tourism === "hostel"
    )
      return "hotel_pousada";
    return null;
  }
  if (tags["leisure"] === "fitness_centre") return "academia";
  const craft = tags["craft"];
  if (craft) {
    if (craft === "beautician" || craft === "hairdresser")
      return "salao_beleza";
    if (craft === "electrician") return "eletricista";
    if (craft === "plumber") return "encanador";
    return "servicos_gerais";
  }
  if (tags["office"]) return "outro";
  return null;
}

/** "12 Rua X, 35900-000 Itabira", or undefined without a street. */
export function addressFromTags(
  tags: Record<string, string>,
  city: string | undefined,
): string | undefined {
  const street = tags["addr:street"] ?? tags["addr:place"];
  if (!street) return undefined;
  const line = [tags["addr:housenumber"], street].filter(Boolean).join(" ");
  const town = [tags["addr:postcode"], tags["addr:city"] ?? city]
    .filter(Boolean)
    .join(" ");
  return [line, town].filter(Boolean).join(", ");
}

function inside([south, west, north, east]: Bbox, lat: number, lon: number) {
  return lat >= south && lat <= north && lon >= west && lon <= east;
}

/**
 * One OSM object as an import row, or the reason it is left out.
 * `city` is the municipality; without it the object's own addr:city is used.
 */
export function osmElementToRow(
  element: OverpassElement,
  city: string | undefined,
  countryCode: string,
  bbox?: Bbox,
): MapResult {
  const ref = `${element.type}/${element.id}`;
  const tags = element.tags ?? {};
  // SPEC 4.1: never private places.
  if (tags["access"] === "private" || tags["access"] === "no")
    return { ok: false, ref, reason: "private" };

  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;
  if (lat === undefined || lon === undefined)
    return { ok: false, ref, reason: "no_location" };
  if (bbox && !inside(bbox, lat, lon))
    return { ok: false, ref, reason: "out_of_area" };

  const category = categoryFromTags(tags);
  if (!category) return { ok: false, ref, reason: "not_commerce" };
  // Objects without a usable name are left out: a made-up name ("Comércio")
  // would be inventing a place, and 14 unnamed fuel stations etc. would all
  // end up with the same name.
  const foundName = [tags["name"], tags["name:pt"], tags["official_name"]]
    .map((n) => n?.trim())
    .find((n): n is string => !!n && n.length >= 2);
  if (!foundName) return { ok: false, ref, reason: "no_name" };
  const name = foundName;

  const town = city ?? tags["addr:city"];
  const row: ImportRow = {
    name: name.trim().slice(0, 120),
    category,
    lat: lat.toFixed(7),
    lng: lon.toFixed(7),
    country_code: countryCode.toUpperCase(),
    osm_ref: ref,
  };
  if (town) row.city = town.slice(0, 120);
  const address = addressFromTags(tags, town);
  if (address) row.address = address.slice(0, 300);
  const bairro = tags["addr:suburb"];
  if (bairro) row.bairro = bairro.slice(0, 120);
  const cep = tags["addr:postcode"];
  if (cep) row.cep = cep.slice(0, 9);
  const telefone = tags["phone"] ?? tags["contact:phone"];
  if (telefone) row.telefone = telefone.slice(0, 20);
  const website = tags["website"] ?? tags["contact:website"];
  if (website) row.website = website.slice(0, 300);
  return { ok: true, row };
}

/**
 * Maps a whole Overpass response. Rows are sorted by city, then name, so each
 * file of a large import covers whole cities and is easy to review.
 */
export function overpassToRows(
  elements: OverpassElement[],
  options: {
    countryCode: string;
    /** One municipality for every row (single-city import). */
    city?: string;
    /** Municipality per OSM reference (country import). */
    cityByRef?: Map<string, string>;
    /** Leave out places outside this box (e.g. overseas territories). */
    bbox?: Bbox;
  },
) {
  const rows: ImportRow[] = [];
  const skipped: { ref: string; reason: SkipReason }[] = [];
  for (const element of elements) {
    const ref = `${element.type}/${element.id}`;
    const city = options.city ?? options.cityByRef?.get(ref);
    const result = osmElementToRow(
      element,
      city,
      options.countryCode,
      options.bbox,
    );
    if (result.ok) rows.push(result.row);
    else skipped.push({ ref: result.ref, reason: result.reason });
  }
  rows.sort(
    (a, b) =>
      (a.city ?? "").localeCompare(b.city ?? "", "pt-BR") ||
      (a.name ?? "").localeCompare(b.name ?? "", "pt-BR"),
  );
  return { rows, skipped };
}

/** Splits rows into files the admin screen accepts (at most MAX_IMPORT_ROWS each). */
export function chunkRows(
  rows: ImportRow[],
  size = MAX_IMPORT_ROWS,
): ImportRow[][] {
  const chunks: ImportRow[][] = [];
  for (let i = 0; i < rows.length; i += size)
    chunks.push(rows.slice(i, i + size));
  return chunks;
}
