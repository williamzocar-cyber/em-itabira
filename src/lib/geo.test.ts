import { describe, expect, it } from "vitest";
import { distanceMeters, distanceParts, roundBbox } from "./geo";
import { detectMapsPlatform, directionsUrl } from "./directions";

describe("distanceMeters", () => {
  it("is about 21 km from Itabira centre to Ipoema", () => {
    const d = distanceMeters(
      { lat: -19.6239, lng: -43.2312 },
      { lat: -19.55, lng: -43.42 },
    );
    expect(d).toBeGreaterThan(20000);
    expect(d).toBeLessThan(23000);
  });

  it("is zero for the same point", () => {
    expect(
      distanceMeters(
        { lat: -19.62, lng: -43.23 },
        { lat: -19.62, lng: -43.23 },
      ),
    ).toBe(0);
  });
});

describe("roundBbox", () => {
  it("rounds outward to 3 decimals so the area never shrinks", () => {
    expect(
      roundBbox({
        minLng: -43.23119,
        minLat: -19.62341,
        maxLng: -43.20001,
        maxLat: -19.6,
      }),
    ).toEqual({
      minLng: -43.232,
      minLat: -19.624,
      maxLng: -43.2,
      maxLat: -19.6,
    });
  });
});

describe("distanceParts", () => {
  it("uses metres rounded to 10 below 1 km and km with one decimal above", () => {
    expect(distanceParts(3)).toEqual({ value: 10, unit: "meter" });
    expect(distanceParts(624)).toEqual({ value: 620, unit: "meter" });
    expect(distanceParts(1249)).toEqual({ value: 1.2, unit: "kilometer" });
  });
});

describe("directions", () => {
  it("picks the maps app from the user agent", () => {
    expect(
      detectMapsPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      ),
    ).toBe("apple");
    expect(detectMapsPlatform("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe(
      "google",
    );
    expect(
      detectMapsPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"),
    ).toBe("osm");
  });

  it("sends only the destination", () => {
    const point = { lat: -19.6239, lng: -43.2312 };
    expect(directionsUrl(point, "google")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=-19.6239%2C-43.2312",
    );
    expect(directionsUrl(point, "apple", "Padaria")).toBe(
      "https://maps.apple.com/?daddr=-19.6239%2C-43.2312&q=Padaria",
    );
    expect(directionsUrl(point, "osm")).toContain(
      "route=%3B-19.6239%2C-43.2312",
    );
  });
});
