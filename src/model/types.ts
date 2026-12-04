// Types of the model: inputs (English names only) and the daily summary every page reads.
// Spanish field names of the files in assets/data/ are mapped once, in src/server/assets.ts.

export type Lang = "es" | "en";

export interface Bilingual {
  es: string;
  en: string;
}

export type Level = "high" | "medium" | "low" | "none";

// ---------------------------------------------------------------- inputs

export interface TerrainGrid {
  north: number;
  south: number;
  west: number;
  east: number;
  columns: number;
  rows: number;
  /** [east-west, north-south] size of a cell in meters. */
  cellMeters: [number, number];
  /** Meters above sea level, rows north to south, columns west to east. */
  z: Float32Array;
  /** Where the grid came from, for the summary. */
  source: string;
}

export interface Weather {
  /** One date per simulated day, YYYY-MM-DD. */
  dates: string[];
  /** Daily rain, mm. */
  rainMm: number[];
  /** Daily mean temperature, degrees C. */
  meanTemp: number[];
  /** FAO-56 reference evaporation, mm per day. */
  et0Mm: number[];
  /** Hourly rain, mm, dates.length * 24 values; null when the hourly series does not match the days. */
  hourlyMm: Float32Array | null;
  /** Where this series came from. */
  origin: "live" | "saved" | "backup" | "file";
  /** Date the response was downloaded or produced, as the file states it. */
  fetchedOn: string | null;
}

export interface Pump {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  flowLps: number;
  /** Source of the flow as the file states it; text starting with "supuesto" means assumed. */
  flowSource: string;
  assumed: boolean;
  /** First day, inclusive. */
  from: string;
  /** Last day, inclusive; null means still working. */
  to: string | null;
  sourceKey: string;
  sourceUrl: string | null;
}

export type PlaceKind = "school" | "health" | "university" | "market";

export interface Place {
  /** Name in title case. */
  name: string;
  /** Name without a leading school code, for the reference place. */
  shortName: string;
  /** True when the original name was only digits. */
  digitsOnly: boolean;
  kind: PlaceKind;
  detail: string;
  students: number | null;
  lat: number;
  lon: number;
  people: number;
}

export interface Basin {
  name: string;
  district: string;
  lat: number;
  lon: number;
  approximate: boolean;
}

export interface District {
  id: string;
  name: string;
  cases2026: number;
  ratePer100k: number;
  deaths: number;
  casesWeek: number;
  cases2025: number;
  /** MultiPolygon rings as [lon, lat] pairs: polygons[polygon][ring][point]. */
  polygons: number[][][][];
}

export interface PressPlace {
  name: string;
  lat: number;
  lon: number;
}

export type ReportType = "water" | "containers" | "dried";
export type ReportOrigin = "gps" | "map" | "brigada" | "noticia";
export type ContainerKind = "bucket" | "tire" | "tank" | "other";

export interface Report {
  id: string;
  type: ReportType;
  lat: number;
  lon: number;
  /** Day the water was seen, YYYY-MM-DD. */
  date: string;
  receivedAt: string;
  origin: ReportOrigin;
  depthCm: number | null;
  approxDepth: boolean;
  containers: ContainerKind[];
  /** File name of the photo inside DATA_DIR/photos, or null. */
  photo: string | null;
  sourceUrl: string | null;
  note: string;
  /** GPS accuracy in meters. */
  precision: number | null;
  /** True when the location is approximate (a brigade whose GPS failed). */
  approxLocation: boolean;
  /** True when a brigade report carried the right brigade code. */
  fromBrigade: boolean;
}

export interface DengueWeekly {
  weeks: number[];
  /** Weekly cases of the series the file names. */
  cases: (number | null)[];
  /** Weekly cases of the department. */
  departmentCases: (number | null)[];
  peakWeek: number;
  peakDates: Bilingual;
  seriesNote: string;
}

export interface ValidationNow {
  dengue: DengueWeekly & {
    year: number;
    totals: Bilingual;
    source: Bilingual;
    completeThroughWeek: number;
  };
  flood: {
    summaryEs: string;
    eventDate: string;
    places: PressPlace[];
    source: Bilingual;
  };
  context: Bilingual;
}

export interface Validation2023 {
  dengue: DengueWeekly & { source: Bilingual };
  flood: { places: PressPlace[]; source: Bilingual };
}

export interface RainSource {
  origin: Weather["origin"];
  fetchedOn: string | null;
}

// ---------------------------------------------------------------- engine outputs

export interface BalanceTotals {
  rain: number;
  set: number;
  removed: number;
  onTerrain: number;
  outflow: number;
  losses: number;
  pumped: number;
}

/** What one simulation of the season produces. Arrays are indexed by day, then cell (row-major, unpadded). */
export interface SeasonResult {
  dates: string[];
  columns: number;
  rows: number;
  river: Uint8Array;
  /** End-of-day depth in meters, after the day's corrections. */
  endDepth: Float32Array[];
  /** Highest depth of the day in meters. */
  maxDepth: Float32Array[];
  /** Water that left each cell during the day, meters. */
  outflow: Float32Array[];
  /** Cumulative totals at the end of each day, in meters over the whole grid (sum over cells). */
  totals: BalanceTotals[];
  /** Imbalance over cumulative rain at the end of each day (0 when no rain yet). */
  balanceError: number[];
  worstBalanceError: number;
  /** What the model said in each judged report's own cell, before the report was applied. */
  modelSaid: Map<string, { maxCm: number; endCm: number }>;
}

// ---------------------------------------------------------------- the summary

export type ReportStatus = "in_doubt" | "expired" | "confirmed" | "not_verified";
export type ReportOutcome = "hit" | "false_alarm" | "missed";

export interface ReportSummary {
  id: string;
  type: ReportType;
  lat: number;
  lon: number;
  date: string;
  origin: ReportOrigin;
  fromBrigade: boolean;
  depthCm: number | null;
  approxDepth: boolean;
  containers: ContainerKind[];
  photo: string | null;
  sourceUrl: string | null;
  note: string;
  approxLocation: boolean;
  zone: string | null;
  status: ReportStatus;
  /** Days until a puddle or container report expires; null for dried reports and expired ones. */
  expiresInDays: number | null;
  /** What the model said in the report's cell with earlier reports applied (cm), null when not judged. */
  modelSaidCm: number | null;
  /** What the model said alone (cm), null when not judged. */
  aloneCm: number | null;
  judged: boolean;
  outcomeAlone: ReportOutcome | null;
  outcomeWithReports: ReportOutcome | null;
}

export interface ExposedPlace {
  name: string;
  kind: PlaceKind;
  people: number;
  lat: number;
  lon: number;
  zone: string;
  /** Water of 10 cm or more is near the place on some day of the next 14. */
  waterNearby: boolean;
  /** Many mosquitoes are near the place on some day of the next 14. */
  mosquitoesNearby: boolean;
  /** First day of the next 14 on which the place is exposed. */
  from: string;
  /** Press link when the press reported the place flooded, else null. */
  pressUrl: string | null;
}

export interface ZonePump {
  id: string;
  name: string;
  flowLps: number;
  assumed: boolean;
  activeToday: boolean;
}

export interface ZoneSummary {
  id: string;
  column: number;
  row: number;
  bounds: { north: number; south: number; west: number; east: number };
  center: { lat: number; lon: number };
  district: string | null;
  referencePlace: string | null;
  /** Aligned with summary.days.dates. */
  hectaresByDay: number[];
  deepestCmByDay: number[];
  deepestCmToday: number;
  deepestCmNext7: number;
  daysInARow: number;
  /** Aligned with summary.weeks. */
  mosquitoByWeek: number[];
  /** Normalized mosquito value of the current week and its level. */
  mosquitoToday: number;
  levelToday: Level;
  /** Highest value over the current week and the next 2, its level and the zone's peak day. */
  alert: { value: number; level: Level; peakDate: string | null };
  priority: {
    rank: number;
    score: number;
    reasons: Bilingual[];
    action: Bilingual;
  };
  exposedPlaces: ExposedPlace[];
  people: number;
  reportIds: string[];
  pumps: ZonePump[];
  /** Sum of container weights reported in the last 7 days. */
  containerWeight: number;
}

export interface WeekSummary {
  start: string;
  end: string;
  year: number;
  week: number;
  /** True when the week starts after today. */
  forecast: boolean;
  current: boolean;
}

export interface LayerPair {
  water: string;
  mosquito: string;
}

export interface Replay2023 {
  computedAt: string;
  window: { from: string; to: string };
  warningDate: string;
  warningWeek: number;
  modelPeakDate: string;
  modelPeakWeek: number;
  realPeakWeek: number;
  realPeakDates: Bilingual;
  weeksOfWarning: number;
  /** Real peak week minus model peak week: positive means the model peaked earlier. */
  peakWeeksEarly: number;
  /** 95th percentile of the positive 7-day risk used to normalize, as the brief calls "risk percentile". */
  riskPercentile: number;
  basinAuc: number | null;
  basinCount: number;
  pressWet: number;
  pressTotal: number;
  /** Day mosquitoes start counting for exposure: 21 days after standing water reaches half its maximum. */
  mosquitoStartDate: string | null;
  worstBalanceError: number;
}

export interface Summary {
  version: number;
  generatedAt: string;
  today: string;
  epiWeek: { year: number; week: number; start: string };
  terrain: string;
  engine: "cpu" | "gpu";
  area: {
    id: string;
    name: Bilingual;
    north: number;
    south: number;
    west: number;
    east: number;
    /** False for blocks other than the main one: the 2023 replay and validation files cover the main block only. */
    isMainBlock: boolean;
  };
  grid: { columns: number; rows: number; cellMeters: [number, number]; zoneCells: number; zoneCount: number };
  days: { dates: string[]; todayIndex: number };
  rain: {
    dailyMm: number[];
    last7Mm: number;
    next7Mm: number;
    restMm: number;
    lastDay: string;
    source: Bilingual;
    storm: { from: string; to: string; mm: number; pressMm: number | null } | null;
  };
  forecast: {
    mosquitoPeak: string | null;
    peakAtEndOfForecast: boolean;
    daysToCases: number | null;
    casesStart: string | null;
    casesStartWeek: { year: number; week: number } | null;
  };
  dengue: {
    districts: {
      id: string;
      name: string;
      cases2026: number;
      cases2025: number;
      ratePer100k: number;
      deaths: number;
      casesWeek: number;
    }[];
    department: Bilingual;
    source: Bilingual;
    peakWeek: number;
    peakDates: Bilingual;
    completeThroughWeek: number;
    /** Weekly cases of the department up to the last complete week, with their week numbers. */
    weeklyDepartment: { weeks: number[]; cases: (number | null)[] };
    context: Bilingual;
  } | null;
  measurement: {
    judged: number;
    hitsAlone: number;
    hitsWithReports: number;
    falseAlarmsAlone: number;
    missedAlone: number;
    falseAlarmsWithReports: number;
    missedWithReports: number;
    pressWet: number;
    pressTotal: number;
    basinAuc: number | null;
    basinCount: number;
  };
  weeks: WeekSummary[];
  zones: ZoneSummary[];
  reports: ReportSummary[];
  layers: {
    today: LayerPair;
    weeks: { start: string; water: string; mosquito: string }[];
  };
  pumps: (Pump & { activeToday: boolean })[];
  replay2023: Replay2023 | null;
  calculation: {
    by: string;
    seconds: number;
    reportsTotal: number;
    reportsApplied: number;
    worstBalanceError: number;
    weather: "live" | "saved" | "backup" | "file";
  };
}
