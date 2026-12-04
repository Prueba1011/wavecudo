// Exposed places (BRIEF.md section 4 "Exposed places").
// A place is exposed on a day when the day's highest depth is 10 cm or more in any non-river cell of the 5 x 5 cells
// around it, or when the normalized 7-day risk is 0.3 or more in any of the 7 x 7 cells around it. The mosquito test
// applies only from the day the city's 7-day risk first reaches 10 % of its maximum in the season.
import { cellOf, distanceMeters } from "./terrain";
import type { ExposedPlace, Place, Report, SeasonResult, TerrainGrid } from "./types";

export const WATER_EXPOSURE_M = Math.fround(0.1);
export const MOSQUITO_EXPOSURE = 0.3;
export const EXPOSURE_DAYS_AHEAD = 14;

/** Places with the same name within 150 m count once. The first one in the file stays (the MINEDU and SUSALUD records come before the OpenStreetMap ones). */
export function dedupePlaces(places: Place[]): Place[] {
  const kept: Place[] = [];
  for (const place of places) {
    const key = place.name.toLocaleLowerCase("es");
    const dup = kept.some((k) => k.name.toLocaleLowerCase("es") === key && distanceMeters(k.lat, k.lon, place.lat, place.lon) <= 150);
    if (!dup) kept.push(place);
  }
  return kept;
}

/** First day on which the city's 7-day risk reaches 10 % of its maximum in the season (index), or null. */
export function mosquitoStartDay(city7: Float64Array): number | null {
  let max = 0;
  for (const v of city7) if (v > max) max = v;
  if (max <= 0) return null;
  for (let d = 0; d < city7.length; d++) if (city7[d] >= 0.1 * max) return d;
  return null;
}

export interface ExposureInput {
  terrain: TerrainGrid;
  season: SeasonResult;
  risk7: Float32Array[];
  p95: number;
  todayIndex: number;
  /** Index of the first day the mosquito test applies; null means it never applies. */
  mosquitoFrom: number | null;
  places: Place[];
  /** News reports, to link the places the press reported flooded. */
  reports: Report[];
  zoneOfCell: (cell: number) => string | null;
}

export function computeExposure(input: ExposureInput): ExposedPlace[] {
  const { terrain, season, risk7, p95, todayIndex } = input;
  const { columns, rows } = terrain;
  const lastDay = season.dates.length - 1;
  const lastCheck = Math.min(lastDay, todayIndex + EXPOSURE_DAYS_AHEAD);
  const news = input.reports.filter((r) => r.origin === "noticia" && r.type === "water" && r.sourceUrl);
  const exposed: ExposedPlace[] = [];

  for (const place of dedupePlaces(input.places)) {
    const cell = cellOf(terrain, place.lat, place.lon);
    if (cell < 0) continue;
    const r0 = Math.floor(cell / columns);
    const c0 = cell - r0 * columns;
    let waterNearby = false;
    let mosquitoesNearby = false;
    let from: number | null = null;
    for (let d = todayIndex; d <= lastCheck; d++) {
      let exposedToday = false;
      const max = season.maxDepth[d];
      for (let r = Math.max(0, r0 - 2); r <= Math.min(rows - 1, r0 + 2) && !exposedToday; r++) {
        for (let c = Math.max(0, c0 - 2); c <= Math.min(columns - 1, c0 + 2); c++) {
          const q = r * columns + c;
          if (season.river[q] === 0 && max[q] >= WATER_EXPOSURE_M) {
            exposedToday = true;
            waterNearby = true;
            break;
          }
        }
      }
      if (input.mosquitoFrom !== null && d >= input.mosquitoFrom) {
        const risk = risk7[d];
        let found = false;
        for (let r = Math.max(0, r0 - 3); r <= Math.min(rows - 1, r0 + 3) && !found; r++) {
          for (let c = Math.max(0, c0 - 3); c <= Math.min(columns - 1, c0 + 3); c++) {
            if (risk[r * columns + c] / p95 >= MOSQUITO_EXPOSURE) {
              found = true;
              break;
            }
          }
        }
        if (found) {
          exposedToday = true;
          mosquitoesNearby = true;
        }
      }
      if (exposedToday && from === null) from = d;
    }
    if (from === null) continue;
    const zone = input.zoneOfCell(cell);
    if (!zone) continue;
    let pressUrl: string | null = null;
    let best = 200;
    for (const r of news) {
      const dist = distanceMeters(place.lat, place.lon, r.lat, r.lon);
      if (dist <= best) {
        best = dist;
        pressUrl = r.sourceUrl;
      }
    }
    exposed.push({
      name: place.name,
      kind: place.kind,
      people: place.people,
      lat: place.lat,
      lon: place.lon,
      zone,
      waterNearby,
      mosquitoesNearby,
      from: season.dates[from],
      pressUrl,
    });
  }
  return exposed;
}
