import { describe, expect, it } from "vitest";
import {
  MAX_IMPORT_ROWS,
  detectDelimiter,
  parseCsv,
  readImportCsv,
  toCsv,
} from "./csv.ts";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and a BOM", () => {
    const text = '﻿name,notes\r\n"Padaria ""Pão""","a, b\nc"\r\n\r\n';
    expect(parseCsv(text)).toEqual([
      ["name", "notes"],
      ['Padaria "Pão"', "a, b\nc"],
    ]);
  });

  it("detects semicolons from Brazilian spreadsheets", () => {
    expect(detectDelimiter("name;category;lat;lng\n")).toBe(";");
    expect(detectDelimiter("name,category,lat,lng\n")).toBe(",");
    expect(parseCsv("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("readImportCsv", () => {
  it("maps columns by header name, any case and order", () => {
    const result = readImportCsv(
      "LNG;Name;lat;Category;unknown\n-43,23;Padaria;-19,62;padaria;x\n",
    );
    expect(result).toEqual({
      ok: true,
      rows: [
        { lng: "-43.23", name: "Padaria", lat: "-19.62", category: "padaria" },
      ],
    });
  });

  it("reports missing required columns", () => {
    expect(readImportCsv("name,lat\nA,1\n")).toEqual({
      ok: false,
      error: "missing_columns",
      missing: ["category", "lng"],
    });
  });

  it("rejects empty files and files that are too long", () => {
    expect(readImportCsv("name,category,lat,lng\n")).toEqual({
      ok: false,
      error: "empty",
    });
    const many = Array.from(
      { length: MAX_IMPORT_ROWS + 1 },
      () => "A,restaurante,1,1",
    );
    expect(
      readImportCsv(["name,category,lat,lng", ...many].join("\n")),
    ).toEqual({ ok: false, error: "too_many_rows" });
  });

  it("reads back what toCsv writes", () => {
    const rows = [
      {
        name: 'Padaria "Pão Dourado", Centro',
        category: "padaria",
        lat: "-19.62",
        lng: "-43.23",
        osm_ref: "node/1",
      },
    ];
    expect(readImportCsv(toCsv(rows))).toEqual({ ok: true, rows });
  });
});
