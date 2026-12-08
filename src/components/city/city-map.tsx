"use client";

import { MAP_STYLE } from "@/components/map/maplibre-setup";
import type { FeatureCollection, Point } from "geojson";
import { useMemo } from "react";
import Map, {
  Layer,
  NavigationControl,
  Source,
  type MapLayerMouseEvent,
} from "react-map-gl/maplibre";
import { useRouter } from "@/i18n/navigation";
import { DEFAULT_ZOOM, ITABIRA } from "@/lib/geo";
import { placePath } from "@/lib/places/api";
import type { CityPlace } from "@/lib/places/cities";
import { STATUS_COLORS } from "@/lib/places/status";

/** Small overview map of a city page: one dot per place, tap → place page. */
export function CityMap({
  label,
  places,
}: {
  label: string;
  places: readonly CityPlace[];
}) {
  const router = useRouter();
  const data = useMemo<FeatureCollection<Point>>(
    () => ({
      type: "FeatureCollection",
      features: places.map((p) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
        properties: { path: placePath(p), status: p.status },
      })),
    }),
    [places],
  );

  const initialViewState = useMemo(() => {
    if (places.length < 2) {
      const first = places[0] ?? ITABIRA;
      return { longitude: first.lng, latitude: first.lat, zoom: DEFAULT_ZOOM };
    }
    const lngs = places.map((p) => p.lng);
    const lats = places.map((p) => p.lat);
    return {
      bounds: [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ] as [[number, number], [number, number]],
      fitBoundsOptions: { padding: 32, maxZoom: 15 },
    };
  }, [places]);

  function handleClick(event: MapLayerMouseEvent) {
    const path = event.features?.[0]?.properties?.path;
    if (typeof path === "string") router.push(path);
  }

  return (
    <div
      role="region"
      aria-label={label}
      className="h-64 overflow-hidden rounded-2xl border"
    >
      <Map
        initialViewState={initialViewState}
        mapStyle={MAP_STYLE}
        style={{ width: "100%", height: "100%" }}
        interactiveLayerIds={["city-places"]}
        onClick={handleClick}
        cursor="pointer"
        cooperativeGestures
        attributionControl={{ compact: true }}
      >
        <NavigationControl showCompass={false} position="top-right" />
        <Source id="city" type="geojson" data={data}>
          <Layer
            id="city-places"
            type="circle"
            paint={{
              "circle-radius": 7,
              "circle-color": [
                "match",
                ["get", "status"],
                "verified",
                STATUS_COLORS.verified,
                "maybe_closed",
                STATUS_COLORS.maybe_closed,
                STATUS_COLORS.unverified,
              ],
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2,
            }}
          />
        </Source>
      </Map>
    </div>
  );
}
