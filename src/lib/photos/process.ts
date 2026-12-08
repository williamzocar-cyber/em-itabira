/**
 * Photo preparation on the device, before anything is uploaded (SPEC 7):
 * - longest side 1600 px (thumbnail 400 px), WebP quality 0.8
 * - drawing into a canvas and re-encoding keeps only pixels: EXIF, GPS and all
 *   other metadata are dropped. containsMetadata() is used by tests to prove it.
 * Safari cannot encode WebP from a canvas; there we fall back to JPEG, which is
 * re-encoded the same way and therefore also has no metadata.
 */
export const MAX_EDGE = 1600;
export const THUMB_EDGE = 400;
export const QUALITY = 0.8;

export interface ProcessedPhoto {
  main: Blob;
  thumb: Blob;
  width: number;
  height: number;
  extension: "webp" | "jpg";
}

export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(
  source: ImageBitmap,
  max: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const size = fitWithin(source.width, source.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("unsupported");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, size.width, size.height);
  let blob = await canvasToBlob(canvas, "image/webp", QUALITY);
  if (!blob || blob.type !== "image/webp")
    blob = await canvasToBlob(canvas, "image/jpeg", 0.85);
  if (!blob) throw new Error("unsupported");
  return { blob, ...size };
}

export async function processPhoto(file: Blob): Promise<ProcessedPhoto> {
  let bitmap: ImageBitmap;
  try {
    // from-image: phone photos taken sideways are turned the right way up.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("unsupported");
  }
  try {
    const main = await encode(bitmap, MAX_EDGE);
    const thumb = await encode(bitmap, THUMB_EDGE);
    return {
      main: main.blob,
      thumb: thumb.blob,
      width: main.width,
      height: main.height,
      extension: main.blob.type === "image/webp" ? "webp" : "jpg",
    };
  } finally {
    bitmap.close();
  }
}

// ---------------------------------------------------------------------------
// Metadata detection (used by tests to prove that nothing leaks)
// ---------------------------------------------------------------------------

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

/** Chunk names of a WebP (RIFF) file, e.g. ["VP8 "] or ["VP8X", "VP8 ", "EXIF"]. */
export function webpChunks(bytes: Uint8Array): string[] {
  if (
    bytes.length < 12 ||
    ascii(bytes, 0, 4) !== "RIFF" ||
    ascii(bytes, 8, 4) !== "WEBP"
  )
    return [];
  const chunks: string[] = [];
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const name = ascii(bytes, offset, 4);
    const size =
      bytes[offset + 4] |
      (bytes[offset + 5] << 8) |
      (bytes[offset + 6] << 16) |
      (bytes[offset + 7] << 24);
    chunks.push(name);
    offset += 8 + size + (size % 2); // chunks are padded to an even size
  }
  return chunks;
}

/** JPEG marker segments, e.g. ["SOI", "APP0", "APP1", ...] (stops at image data). */
export function jpegSegments(bytes: Uint8Array): string[] {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return [];
  const segments = ["SOI"];
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda) break; // start of scan
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    segments.push(
      marker >= 0xe0 && marker <= 0xef
        ? `APP${marker - 0xe0}`
        : `0x${marker.toString(16)}`,
    );
    offset += 2 + length;
  }
  return segments;
}

/** True if the file carries EXIF/XMP metadata (where GPS positions are stored). */
export function containsMetadata(bytes: Uint8Array): boolean {
  const chunks = webpChunks(bytes);
  if (chunks.length > 0)
    return chunks.includes("EXIF") || chunks.includes("XMP ");
  const segments = jpegSegments(bytes);
  if (segments.length > 0) return segments.includes("APP1");
  // Unknown format: look for the EXIF signature anywhere.
  for (let i = 0; i + 6 <= bytes.length; i++) {
    if (ascii(bytes, i, 6) === "Exif\0\0") return true;
  }
  return false;
}
