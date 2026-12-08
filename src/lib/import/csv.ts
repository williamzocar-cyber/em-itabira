// Admin CSV import format (SPEC 14, Faz 8). Shared by the admin screen and
// scripts/import-osm.ts, so it only uses relative imports (Node runs the script directly).

export const IMPORT_COLUMNS = [
  "name",
  "category",
  "lat",
  "lng",
  "address",
  "bairro",
  "cep",
  "city",
  "country_code",
  "whatsapp",
  "telefone",
  "instagram",
  "website",
  "delivery",
  "cnpj",
  "faixa_preco",
  "notes",
  "osm_ref",
] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

export const REQUIRED_COLUMNS = ["name", "category", "lat", "lng"] as const;
export const MAX_IMPORT_ROWS = 500;

/** One row as sent to admin_import_places. Empty cells are left out. */
export type ImportRow = Partial<Record<ImportColumn, string>>;

export type ReadCsvResult =
  | { ok: true; rows: ImportRow[] }
  | { ok: false; error: "empty" | "too_many_rows" }
  | { ok: false; error: "missing_columns"; missing: string[] };

/** Comma or semicolon (Brazilian Excel), whichever the header line uses more. */
export function detectDelimiter(text: string): "," | ";" {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => firstLine.split(ch).length - 1;
  return count(";") > count(",") ? ";" : ",";
}

/** RFC 4180 CSV: quoted cells, "" inside quotes, CRLF or LF, optional BOM. */
export function parseCsv(input: string, delimiter = detectDelimiter(input)) {
  const text = input.replace(/^﻿/, "");
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      record.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(cell);
      records.push(record);
      record = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || record.length > 0) {
    record.push(cell);
    records.push(record);
  }
  // Blank lines (e.g. at the end of the file) are not rows.
  return records.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Reads an import file: header names are matched case-insensitively, unknown columns ignored. */
export function readImportCsv(text: string): ReadCsvResult {
  const [header, ...body] = parseCsv(text);
  if (!header || body.length === 0) return { ok: false, error: "empty" };

  const names = header.map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length > 0)
    return { ok: false, error: "missing_columns", missing };
  if (body.length > MAX_IMPORT_ROWS)
    return { ok: false, error: "too_many_rows" };

  const rows = body.map((cells) => {
    const row: ImportRow = {};
    names.forEach((name, index) => {
      if (!(IMPORT_COLUMNS as readonly string[]).includes(name)) return;
      let value = (cells[index] ?? "").trim();
      // Brazilian spreadsheets write decimals with a comma: -19,6239.
      if (name === "lat" || name === "lng") value = value.replace(",", ".");
      if (value !== "") row[name as ImportColumn] = value;
    });
    return row;
  });
  return { ok: true, rows };
}

function quote(value: string) {
  return /[",;\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Writes rows in the import format (comma separated, header first). */
export function toCsv(rows: ImportRow[]): string {
  const lines = [IMPORT_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(IMPORT_COLUMNS.map((c) => quote(row[c] ?? "")).join(","));
  }
  return lines.join("\n") + "\n";
}
