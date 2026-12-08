"use client";

import { useSyncExternalStore } from "react";
import { routing } from "@/i18n/routing";
import { matchPlacePathname } from "@/lib/places/api";
import { EditPlaceScreen } from "./edit-place-screen";
import { PlaceDetailView } from "./place-detail-view";

const subscribeNoop = () => () => {};

/** Reads the place id from the address bar (used for places not in the static build). */
export function usePlaceFromLocation() {
  const pathname = useSyncExternalStore(
    subscribeNoop,
    () => window.location.pathname,
    () => null,
  );
  return pathname ? matchPlacePathname(pathname, routing.locales) : null;
}

export function PlaceFromLocation() {
  const match = usePlaceFromLocation();
  if (!match) return null;
  return match.view === "edit" ? (
    <EditPlaceScreen id={match.id} />
  ) : (
    <PlaceDetailView id={match.id} />
  );
}
