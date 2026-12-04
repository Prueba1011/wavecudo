"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { loadLeaflet, type Leaflet, type MapApi } from "./leaflet-map";

/**
 * Creates a Leaflet map in the element once the library is loaded, and removes it when the component goes away.
 * `build` runs once per `key`; it must create the map with `createMap`.
 */
export function useLeafletMap(key: string | null, build: (L: Leaflet, element: HTMLElement) => MapApi): { ref: RefObject<HTMLDivElement | null>; api: MapApi | null } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [api, setApi] = useState<MapApi | null>(null);
  const buildRef = useRef(build);
  buildRef.current = build;

  useEffect(() => {
    if (!key || !ref.current) return;
    let cancelled = false;
    let created: MapApi | null = null;
    loadLeaflet().then((L) => {
      if (cancelled || !ref.current) return;
      created = buildRef.current(L, ref.current);
      setApi(created);
    });
    return () => {
      cancelled = true;
      created?.map.remove();
      setApi(null);
    };
  }, [key]);

  return { ref, api };
}