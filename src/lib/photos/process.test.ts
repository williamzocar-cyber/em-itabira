import { describe, expect, it } from "vitest";
import { addGpsExif, TINY_JPEG } from "../../../tests/fixtures/exif";
import {
  containsMetadata,
  fitWithin,
  jpegSegments,
  webpChunks,
} from "./process";

function webp(...chunks: [string, number][]): Uint8Array {
  const parts = chunks.map(([name, size]) => {
    const chunk = new Uint8Array(8 + size + (size % 2));
    chunk.set(new TextEncoder().encode(name));
    new DataView(chunk.buffer).setUint32(4, size, true);
    return chunk;
  });
  const body = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(12 + body);
  out.set(new TextEncoder().encode("RIFF"));
  new DataView(out.buffer).setUint32(4, 4 + body, true);
  out.set(new TextEncoder().encode("WEBP"), 8);
  let offset = 12;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

describe("fitWithin", () => {
  it("shrinks the longest side to the limit and keeps the ratio", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 400)).toEqual({ width: 300, height: 400 });
  });
  it("never enlarges small photos", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});

describe("metadata detection", () => {
  it("finds the EXIF block a phone camera writes into a JPEG", () => {
    const withGps = addGpsExif(TINY_JPEG);
    expect(jpegSegments(withGps)).toContain("APP1");
    expect(containsMetadata(withGps)).toBe(true);
    expect(containsMetadata(TINY_JPEG)).toBe(false);
  });

  it("reads WebP chunks and flags EXIF/XMP ones", () => {
    expect(webpChunks(webp(["VP8 ", 10]))).toEqual(["VP8 "]);
    expect(containsMetadata(webp(["VP8 ", 10]))).toBe(false);
    expect(
      containsMetadata(webp(["VP8X", 10], ["VP8 ", 11], ["EXIF", 20])),
    ).toBe(true);
    expect(containsMetadata(webp(["VP8X", 10], ["VP8L", 7], ["XMP ", 5]))).toBe(
      true,
    );
  });
});
