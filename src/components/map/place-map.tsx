"use client";

import { MAP_STYLE } from "./maplibre-setup";
import type { FeatureCollection, Point } from "geojson";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Map, {
  Layer,
  NavigationControl,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
  type ViewStateChangeEvent,
} from "react-map-gl/maplibre";
import { DEFAULT_ZOOM, ITABIRA, type Bbox, type LngLat } from "@/lib/geo";
import { CATEGORY_ICON_SVGS } from "@/lib/places/category-icon-svgs";
import { PLACE_CATEGORIES, type PlacePin } from "@/lib/places/schema";
import { STATUS_COLORS } from "@/lib/places/status";

const PLACES_SOURCE = "places";

/** Loads every category icon into the map style as an image named "cat-{category}". */
function loadCategoryIcons(map: MaplibreMap) {
  for (const category of PLACE_CATEGORIES) {
    const name = `cat-${category}`;
    if (map.hasImage(name)) continue;
    const img = new Image(48, 48);
    img.onload = () => {
      if (!map.hasImage(name)) map.addImage(name, img, { pixelRatio: 2 });
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(CATEGORY_ICON_SVGS[category])}`;
  }
}

function toBbox(map: MapRef): Bbox {
  const b = map.getBounds();
  return {
    minLng: b.getWest(),
    minLat: b.getSouth(),
    maxLng: b.getEast(),
    maxLat: b.getNorth(),
  };
}

export interface PlaceMapProps {
  label: string;
  pins: PlacePin[];
  selectedId: string | null;
  userLocation: LngLat | null;
  /** Centre to fly to (changes when the user taps "my location" or picks a list item). */
  focus: { point: LngLat; zoom?: number; key: number } | null;
  onSelect: (id: string) => void;
  onBoundsChange: (bbox: Bbox, center: LngLat) => void;
  onUnavailable: () => void;
}

export function PlaceMap({
  label,
  pins,
  selectedId,
  userLocation,
  focus,
  onSelect,
  onBoundsChange,
  onUnavailable,
}: PlaceMapProps) {
  const mapRef = useRef<MapRef>(null);
  const [cursor, setCursor] = useState<string>("");

  const data = useMemo<FeatureCollection<Point>>(
    () => ({
      type: "FeatureCollection",
      features: pins.map((p) => ({
        type: "Feature",
        id: p.id,
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
        properties: {
          id: p.id,
          category: p.category,
          status: p.status,
          stale: p.is_stale,
          selected: p.id === selectedId,
        },
      })),
    }),
    [pins, selectedId],
  );

  const userData = useMemo<FeatureCollection<Point>>(
    () => ({
      type: "FeatureCollection",
      features: userLocation
        ? [
            {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [userLocation.lng, userLocation.lat],
              },
              properties: {},
            },
          ]
        : [],
    }),
    [userLocation],
  );

  useEffect(() => {
    if (!focus) return;
    mapRef.current?.easeTo({
      center: [focus.point.lng, focus.point.lat],
      zoom: focus.zoom ?? Math.max(mapRef.current.getZoom(), 15),
      duration: 600,
    });
  }, [focus]);

  const reportBounds = useCallback(
    (event?: ViewStateChangeEvent) => {
      const map = mapRef.current;
      if (!map) return;
      const center = event ? event.viewState : map.getCenter();
      onBoundsChange(toBbox(map), {
        lng: "longitude" in center ? center.longitude : center.lng,
        lat: "latitude" in center ? center.latitude : center.lat,
      });
    },
    [onBoundsChange],
  );

  const handleClick = useCallback(
    async (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const map = mapRef.current;
      if (!feature || !map) return;
      const clusterId = feature.properties?.cluster_id as number | undefined;
      if (clusterId !== undefined) {
        const source = map.getSource(PLACES_SOURCE) as
          GeoJSONSource | undefined;
        const zoom = await source?.getClusterExpansionZoom(clusterId);
        const [lng, lat] = (feature.geometry as Point).coordinates;
        map.easeTo({
          center: [lng, lat],
          zoom: zoom ?? map.getZoom() + 2,
          duration: 500,
        });
        return;
      }
      const id = feature.properties?.id as string | undefined;
      if (id) onSelect(id);
    },
    [onSelect],
  );

  return (
    <Map
      ref={mapRef}
      initialViewState={{
        longitude: ITABIRA.lng,
        latitude: ITABIRA.lat,
        zoom: DEFAULT_ZOOM,
      }}
      mapStyle={MAP_STYLE}
      style={{ position: "absolute", inset: 0 }}
      interactiveLayerIds={["clusters", "pins"]}
      cursor={cursor}
      onMouseEnter={() => setCursor("pointer")}
      onMouseLeave={() => setCursor("")}
      onClick={handleClick}
      onLoad={(e) => {
        loadCategoryIcons(e.target);
        reportBounds();
      }}
      onMoveEnd={reportBounds}
      onError={(e) => {
        // WebGL missing or style unreachable: the list still works.
        if (!mapRef.current?.loaded()) onUnavailable();
        console.warn("[map]", e.error);
      }}
      // Credits are drawn by MapAttribution on the map screen (first paint).
      attributionControl={false}
      aria-label={label}
      maxZoom={19}
      minZoom={3}
    >
      <NavigationControl position="top-right" showCompass={false} />

      <Source
        id={PLACES_SOURCE}
        type="geojson"
        data={data}
        cluster
        clusterMaxZoom={14}
        clusterRadius={48}
      >
        <Layer
          id="clusters"
          type="circle"
          filter={["has", "point_count"]}
          paint={{
            "circle-color": STATUS_COLORS.verified,
            "circle-opacity": 0.9,
            "circle-radius": [
              "step",
              ["get", "point_count"],
              18,
              10,
              22,
              50,
              28,
            ],
            "circle-stroke-width": 3,
            "circle-stroke-color": "#ffffff",
          }}
        />
        <Layer
          id="cluster-count"
          type="symbol"
          filter={["has", "point_count"]}
          layout={{
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["Noto Sans Bold"],
            "text-size": 14,
            "text-allow-overlap": true,
          }}
          paint={{ "text-color": "#ffffff" }}
        />
        <Layer
          id="pins"
          type="circle"
          filter={["!", ["has", "point_count"]]}
          paint={{
            "circle-color": [
              "match",
              ["get", "status"],
              "verified",
              STATUS_COLORS.verified,
              "maybe_closed",
              STATUS_COLORS.maybe_closed,
              "closed",
              STATUS_COLORS.closed,
              STATUS_COLORS.unverified,
            ],
            "circle-radius": ["case", ["get", "selected"], 20, 16],
            "circle-opacity": [
              "case",
              ["get", "stale"],
              0.45,
              ["==", ["get", "status"], "unverified"],
              0.7,
              1,
            ],
            "circle-stroke-width": ["case", ["get", "selected"], 4, 2],
            "circle-stroke-color": [
              "case",
              ["get", "selected"],
              "#111827",
              "#ffffff",
            ],
          }}
        />
        <Layer
          id="pin-icons"
          type="symbol"
          filter={["!", ["has", "point_count"]]}
          layout={{
            "icon-image": ["concat", "cat-", ["get", "category"]],
            "icon-size": 0.85,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          }}
          paint={{ "icon-opacity": ["case", ["get", "stale"], 0.6, 1] }}
        />
        <Layer
          id="pin-unverified-badge"
          type="symbol"
          filter={[
            "all",
            ["!", ["has", "point_count"]],
            ["==", ["get", "status"], "unverified"],
          ]}
          layout={{
            "text-field": "?",
            "text-font": ["Noto Sans Bold"],
            "text-size": 12,
            "text-offset": [1.1, -1.1],
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          }}
          paint={{
            "text-color": "#111827",
            "text-halo-color": "#ffffff",
            "text-halo-width": 2,
          }}
        />
      </Source>

      <Source id="user-location" type="geojson" data={userData}>
        <Layer
          id="user-location-halo"
          type="circle"
          paint={{
            "circle-radius": 14,
            "circle-color": "#2563eb",
            "circle-opacity": 0.2,
          }}
        />
        <Layer
          id="user-location-dot"
          type="circle"
          paint={{
            "circle-radius": 7,
            "circle-color": "#2563eb",
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
          }}
        />
      </Source>
    </Map>
  );
}
