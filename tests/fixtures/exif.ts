/**
 * Builds an EXIF block (APP1 segment) containing a GPS position, like the one a
 * phone camera writes, and inserts it into a JPEG. Used to prove that uploads
 * never carry the position (SPEC 7).
 */
export const FIXTURE_LATITUDE = [19, 37, 26.04] as const; // 19°37'26.04" S (Itabira)

function exifWithGps(): Uint8Array {
  const tiff = new Uint8Array(80);
  const view = new DataView(tiff.buffer);
  // TIFF header, little endian
  tiff.set([0x49, 0x49, 0x2a, 0x00]);
  view.setUint32(4, 8, true);
  // IFD0: 1 entry -> GPSInfo (0x8825) pointing at offset 26
  view.setUint16(8, 1, true);
  view.setUint16(10, 0x8825, true);
  view.setUint16(12, 4, true); // LONG
  view.setUint32(14, 1, true);
  view.setUint32(18, 26, true);
  view.setUint32(22, 0, true); // no next IFD
  // GPS IFD at 26: GPSLatitudeRef "S", GPSLatitude (3 rationals at offset 56)
  view.setUint16(26, 2, true);
  view.setUint16(28, 0x0001, true);
  view.setUint16(30, 2, true); // ASCII
  view.setUint32(32, 2, true);
  tiff.set([0x53, 0x00, 0x00, 0x00], 36); // "S\0"
  view.setUint16(40, 0x0002, true);
  view.setUint16(42, 5, true); // RATIONAL
  view.setUint32(44, 3, true);
  view.setUint32(48, 56, true);
  view.setUint32(52, 0, true);
  const [deg, min, sec] = FIXTURE_LATITUDE;
  [deg, 1, min, 1, Math.round(sec * 100), 100].forEach((n, i) =>
    view.setUint32(56 + i * 4, n, true),
  );
  const header = new TextEncoder().encode("Exif\0\0");
  const exif = new Uint8Array(header.length + tiff.length);
  exif.set(header);
  exif.set(tiff, header.length);
  return exif;
}

/** Returns a copy of `jpeg` with a GPS EXIF segment right after the SOI marker. */
export function addGpsExif(jpeg: Uint8Array): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("not a JPEG");
  const exif = exifWithGps();
  const length = exif.length + 2;
  const out = new Uint8Array(jpeg.length + 4 + exif.length);
  out.set([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff]);
  out.set(exif, 6);
  out.set(jpeg.subarray(2), 6 + exif.length);
  return out;
}

/** A tiny valid JPEG (1×1 px) for unit tests that never decode pixels. */
export const TINY_JPEG = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
  0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01,
  0x00, 0x00, 0x3f, 0x00, 0xd2, 0xcf, 0x20, 0xff, 0xd9,
]);
