"use client";
// The route the team is building: remembered on the device. The date is not remembered (it starts at tomorrow).
import { useCallback, useEffect, useState } from "react";

const ZONES_KEY = "wavecudo.route";
const BRIGADE_KEY = "wavecudo.route.brigade";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // the route is then not remembered
  }
}

export interface RouteState {
  zones: string[];
  brigade: string;
  toggle: (id: string) => void;
  move: (id: string, delta: -1 | 1) => void;
  remove: (id: string) => void;
  setBrigade: (name: string) => void;
}

export function useRoute(knownZones: string[]): RouteState {
  const [zones, setZones] = useState<string[]>([]);
  const [brigade, setBrigadeState] = useState("");

  useEffect(() => {
    setZones(read<string[]>(ZONES_KEY, []).filter((z) => knownZones.includes(z)));
    setBrigadeState(read<string>(BRIGADE_KEY, ""));
    // known zones do not change while the page is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = useCallback((next: string[]) => {
    setZones(next);
    write(ZONES_KEY, next);
  }, []);

  return {
    zones,
    brigade,
    toggle: (id) => update(zones.includes(id) ? zones.filter((z) => z !== id) : [...zones, id]),
    move: (id, delta) => {
      const i = zones.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= zones.length) return;
      const next = [...zones];
      [next[i], next[j]] = [next[j], next[i]];
      update(next);
    },
    remove: (id) => update(zones.filter((z) => z !== id)),
    setBrigade: (name) => {
      setBrigadeState(name);
      write(BRIGADE_KEY, name);
    },
  };
}
