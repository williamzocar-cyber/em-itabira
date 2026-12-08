"use client";

import { LocateFixed, MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Map, { NavigationControl, type MapRef } from "react-map-gl/maplibre";
import { Button } from "@/components/ui/button";
import type { LngLat } from "@/lib/geo";
import { MAP_STYLE } from "./maplibre-setup";

/**
 * Pick a position by moving the map under a fixed centre pin (easy with one thumb).
 * The chosen point is the place's location; the user's own position is only used
 * to start the map near them and is not stored.
 */
export function LocationPicker({
  value,
  onChange,
  label,
  locateLabel,
  autoLocate,
}: {
  value: LngLat;
  onChange: (point: LngLat) => void;
  label: string;
  locateLabel: string;
  autoLocate: boolean;
}) {
  const mapRef = useRef<MapRef>(null);
  // The map only uses the starting value; afterwards it reports moves through onChange.
  const [initial] = useState(value);

  function locate() {
    navigator.geolocation?.getCurrentPosition(
      (position) =>
        mapRef.current?.flyTo({
          center: [position.coords.longitude, position.coords.latitude],
          zoom: 18,
          duration: 800,
        }),
      () => {},
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  useEffect(() => {
    if (autoLocate) locate();
    // Only on first render: later the user moves the map themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="relative h-[50dvh] min-h-72 overflow-hidden rounded-xl border"
      role="region"
      aria-label={label}
    >
      <Map
        ref={mapRef}
        initialViewState={{
          longitude: initial.lng,
          latitude: initial.lat,
          zoom: 17,
        }}
        mapStyle={MAP_STYLE}
        style={{ position: "absolute", inset: 0 }}
        attributionControl={{ compact: true }}
        onMoveEnd={(e) =>
          onChange({ lng: e.viewState.longitude, lat: e.viewState.latitude })
        }
        maxZoom={20}
      >
        <NavigationControl position="top-right" showCompass={false} />
      </Map>
      {/* Pin tip sits exactly on the map centre. */}
      <MapPin
        aria-hidden="true"
        className="pointer-events-none absolute start-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-full fill-primary text-primary-foreground drop-shadow-md rtl:translate-x-1/2"
        strokeWidth={1.5}
      />
      <Button
        type="button"
        variant="outline"
        className="absolute start-3 bottom-3 h-11 rounded-full px-4 shadow-md"
        onClick={locate}
      >
        <LocateFixed aria-hidden="true" />
        {locateLabel}
      </Button>
    </div>
  );
}
