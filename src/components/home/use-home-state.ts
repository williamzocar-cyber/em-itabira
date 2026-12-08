"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo } from "react";
import {
  hasFilterParams,
  parseFilters,
  writeFilters,
  type PlaceFilters,
} from "@/lib/places/filters";

const FILTERS_STORAGE_KEY = "em-itabira.filters";
const PLACE_PARAM = "place";

function replaceSearch(params: URLSearchParams) {
  const query = params.toString();
  // Next.js keeps useSearchParams in sync with the native History API.
  // Pass null as state: Next.js ignores calls that carry its own internal state.
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}`,
  );
}

/**
 * Filters and the selected place live in the URL so links can be shared (SPEC 8.3),
 * and filters are also remembered on the device.
 */
export function useHomeState() {
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const selectedId = searchParams.get(PLACE_PARAM);

  // Restore remembered filters when the URL has none.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (hasFilterParams(params)) return;
    try {
      const stored = window.localStorage.getItem(FILTERS_STORAGE_KEY);
      if (stored)
        replaceSearch(
          writeFilters(parseFilters(new URLSearchParams(stored)), params),
        );
    } catch {
      // Storage blocked: start with default filters.
    }
  }, []);

  const setFilters = useCallback((next: PlaceFilters) => {
    const params = writeFilters(
      next,
      new URLSearchParams(window.location.search),
    );
    replaceSearch(params);
    try {
      window.localStorage.setItem(
        FILTERS_STORAGE_KEY,
        writeFilters(next).toString(),
      );
    } catch {
      // Not critical.
    }
  }, []);

  const setSelectedId = useCallback((id: string | null) => {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set(PLACE_PARAM, id);
    else params.delete(PLACE_PARAM);
    replaceSearch(params);
  }, []);

  return { filters, setFilters, selectedId, setSelectedId };
}
