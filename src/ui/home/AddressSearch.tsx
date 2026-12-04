"use client";
// "How is your zone doing?": address search with Nominatim (at least 3 characters, up to 6 results, only those inside the zones) and the GPS.
import { useState } from "react";
import type { Summary } from "@/model/types";
import { useT } from "../i18n/provider";
import { zoneAt } from "../lib/levels";

interface Hit {
  display_name: string;
  lat: string;
  lon: string;
}

export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";

// Nominatim allows one request per second at most.
let lastCall = 0;
async function politeFetch(url: string): Promise<Response> {
  const wait = lastCall + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  return fetch(url, { signal: AbortSignal.timeout(10_000), headers: { Accept: "application/json" } });
}

export function AddressSearch({ summary, onPick }: { summary: Summary; onPick: (zoneId: string) => void }) {
  const { t, lang } = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ label: string; zone: string }[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function search(): Promise<void> {
    const q = query.trim();
    setResults(null);
    if (q.length < 3) {
      setMessage(t("search.min"));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const a = summary.area;
      const url = `${NOMINATIM_URL}?format=jsonv2&limit=10&countrycodes=pe&bounded=1&viewbox=${a.west},${a.north},${a.east},${a.south}&accept-language=${lang}&q=${encodeURIComponent(q)}`;
      const response = await politeFetch(url);
      if (!response.ok) throw new Error(String(response.status));
      const hits = (await response.json()) as Hit[];
      const inside = hits
        .map((h) => ({ label: h.display_name, zone: zoneAt(summary, Number(h.lat), Number(h.lon))?.id ?? null }))
        .filter((h): h is { label: string; zone: string } => h.zone !== null)
        .slice(0, 6);
      if (inside.length === 0) setMessage(t("search.none"));
      setResults(inside);
    } catch {
      setMessage(t("search.error"));
    } finally {
      setBusy(false);
    }
  }

  function useLocation(): void {
    setMessage(null);
    if (!navigator.geolocation) {
      setMessage(t("gps.error"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const zone = zoneAt(summary, pos.coords.latitude, pos.coords.longitude);
        if (zone) onPick(zone.id);
        else setMessage(t("gps.outside"));
      },
      () => setMessage(t("gps.error")),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <div>
      <form
        className="finder"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <label className="sr-only" htmlFor="address-input">
          {t("search.label")}
        </label>
        <input id="address-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search.placeholder")} autoComplete="off" />
        <button type="submit" className="btn" disabled={busy}>
          <i className="ti ti-search" aria-hidden="true" /> {t("common.search")}
        </button>
        <button type="button" className="btn secondary" onClick={useLocation}>
          <i className="ti ti-current-location" aria-hidden="true" /> {t("gps.button")}
        </button>
      </form>
      {message ? (
        <p className="small" role="status" data-testid="search-message">
          {message}
        </p>
      ) : null}
      {results && results.length > 0 ? (
        <ul className="results" aria-label={t("search.results")} data-testid="search-results">
          {results.map((r) => (
            <li key={`${r.label}-${r.zone}`}>
              <button
                type="button"
                onClick={() => {
                  setResults(null);
                  onPick(r.zone);
                }}
              >
                <strong className="mono">{r.zone}</strong> · {r.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}