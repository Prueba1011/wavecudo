// Reads the sourced files in assets/data/ and maps their Spanish field names to English, once.
// Nothing here writes to assets/.
import fs from "node:fs";
import path from "node:path";
import { assetsDir } from "./env";
import { parseOpenMeteo } from "../model/weather";
import { peopleFor, stripSchoolCode, titleCase } from "../model/places";
import type {
  Basin,
  Bilingual,
  District,
  Place,
  PlaceKind,
  Pump,
  Report,
  ReportOrigin,
  ReportType,
  TerrainGrid,
  Validation2023,
  ValidationNow,
  Weather,
} from "../model/types";

function readText(name: string): string {
  return fs.readFileSync(path.join(assetsDir(), "data", name), "utf8");
}

function readJsonFile<T>(name: string): T {
  return JSON.parse(readText(name)) as T;
}

// ---------------------------------------------------------------- terrain

interface RawTerrain {
  norte: number;
  sur: number;
  oeste: number;
  este: number;
  columnas: number;
  filas: number;
  celda_m: [number, number];
  z: number[];
}

/** The terrain of the main block, from relieve-fabdem.json. */
export function loadMainTerrain(): TerrainGrid {
  return terrainFromRaw(readJsonFile<RawTerrain>("relieve-fabdem.json"), "FABDEM V1-2 (relieve-fabdem.json)");
}

/** Maps a terrain file in the format of relieve-fabdem.json. Also used for the cropped blocks of spec 6. */
export function terrainFromRaw(raw: RawTerrain, source: string): TerrainGrid {
  if (!Array.isArray(raw.z) || raw.z.length !== raw.columnas * raw.filas) {
    throw new Error(`El relieve no es válido: se esperaban ${raw.columnas * raw.filas} alturas y hay ${raw.z?.length ?? 0}.`);
  }
  return {
    north: raw.norte,
    south: raw.sur,
    west: raw.oeste,
    east: raw.este,
    columns: raw.columnas,
    rows: raw.filas,
    cellMeters: [raw.celda_m[0], raw.celda_m[1]],
    z: Float32Array.from(raw.z),
    source,
  };
}

// ---------------------------------------------------------------- weather

interface RawWeatherFile {
  descargado?: string;
  respuesta: unknown;
}

/** The stored backup of the live forecast (clima-ahora.json). */
export function loadWeatherBackup(): Weather {
  const file = readJsonFile<RawWeatherFile>("clima-ahora.json");
  return parseOpenMeteo(file.respuesta, "backup", file.descargado ?? null);
}

/** Open-Meteo historical weather for 15 January to 30 June 2023. */
export function loadWeather2023(): Weather {
  const file = readJsonFile<RawWeatherFile>("clima-piura-2023.json");
  return parseOpenMeteo(file.respuesta, "file", file.descargado ?? null);
}

// ---------------------------------------------------------------- pumps

interface RawPumpFile {
  fuentes: Record<string, string>;
  bombas: {
    id: string;
    nombre: string;
    tipo: string;
    lat: number;
    lon: number;
    q_ls: number;
    q_origen: string;
    desde: string;
    hasta?: string;
    fuente: string;
  }[];
}

export function loadPumps(): Pump[] {
  const file = readJsonFile<RawPumpFile>("bombeo-2026.json");
  return file.bombas.map((b) => ({
    id: b.id,
    name: b.nombre,
    kind: b.tipo,
    lat: b.lat,
    lon: b.lon,
    flowLps: b.q_ls,
    flowSource: b.q_origen,
    assumed: /^\s*supuesto/i.test(b.q_origen),
    from: b.desde,
    to: b.hasta && b.hasta.length > 0 ? b.hasta : null,
    sourceKey: b.fuente,
    sourceUrl: file.fuentes[b.fuente] ?? null,
  }));
}

// ---------------------------------------------------------------- places

interface GeoFeature<P> {
  properties: P;
  geometry: { type: string; coordinates: unknown };
}

const PLACE_KINDS: Record<string, PlaceKind> = {
  colegio: "school",
  salud: "health",
  universidad: "university",
  mercado: "market",
};

export function loadPlaces(): Place[] {
  const file = readJsonFile<{ features: GeoFeature<{ nombre: string; tipo: string; detalle?: string; alumnos?: number | null }>[] }>(
    "lugares-concurridos.geojson",
  );
  const places: Place[] = [];
  for (const f of file.features) {
    const kind = PLACE_KINDS[f.properties.tipo];
    if (!kind || f.geometry.type !== "Point") continue;
    const [lon, lat] = f.geometry.coordinates as [number, number];
    const detail = f.properties.detalle ?? "";
    const students = typeof f.properties.alumnos === "number" ? f.properties.alumnos : null;
    const { shortName, digitsOnly } = stripSchoolCode(f.properties.nombre);
    places.push({
      name: titleCase(f.properties.nombre),
      shortName: digitsOnly ? shortName : titleCase(shortName),
      digitsOnly,
      kind,
      detail,
      students,
      lat,
      lon,
      people: peopleFor(kind, detail, students),
    });
  }
  return places;
}

// ---------------------------------------------------------------- basins, districts

export function loadBasins(): Basin[] {
  const file = readJsonFile<{ features: GeoFeature<{ nombre: string; distrito: string; aproximado?: boolean }>[] }>(
    "cuencas-ciegas.geojson",
  );
  return file.features.map((f) => {
    const [lon, lat] = f.geometry.coordinates as [number, number];
    return { name: f.properties.nombre, district: f.properties.distrito, lat, lon, approximate: f.properties.aproximado !== false };
  });
}

export function loadDistricts(): District[] {
  const file = readJsonFile<
    {
      features: GeoFeature<{
        ubigeo: string;
        distrito: string;
        casos_2026: number;
        tasa_100mil: number;
        muertes: number;
        casos_se46: number;
        casos_2025: number;
      }>[];
    }
  >("dengue-distritos-2026.geojson");
  return file.features.map((f) => {
    const coords = f.geometry.coordinates as number[][][][] | number[][][];
    const polygons = (f.geometry.type === "Polygon" ? [coords as number[][][]] : (coords as number[][][][])) as number[][][][];
    return {
      id: f.properties.ubigeo,
      name: f.properties.distrito,
      cases2026: f.properties.casos_2026,
      ratePer100k: f.properties.tasa_100mil,
      deaths: f.properties.muertes,
      casesWeek: f.properties.casos_se46,
      cases2025: f.properties.casos_2025,
      polygons,
    };
  });
}

// ---------------------------------------------------------------- validation

function bilingual(es: string, en: string): Bilingual {
  return { es, en };
}

interface RawPlaceList {
  lugares: { nombre: string; lat: number; lon: number }[];
}

export function loadValidationNow(): ValidationNow {
  const raw = readJsonFile<{
    dengue: {
      semanas: number[];
      casos: (number | null)[];
      completas_hasta: number;
      pico_se: number;
      pico_fechas: string;
      pico_fechas_en: string;
      anio: number;
      totales: string;
      totales_en: string;
      serie: string;
      fuente_corta: string;
      fuente_corta_en: string;
    };
    inundacion: RawPlaceList & { resumen: string; fecha_evento: string; fuente_corta: string; fuente_corta_en: string };
    contexto: string;
    contexto_en: string;
  }>("validacion-ahora.json");
  return {
    dengue: {
      weeks: raw.dengue.semanas,
      cases: raw.dengue.casos,
      departmentCases: raw.dengue.casos,
      peakWeek: raw.dengue.pico_se,
      peakDates: bilingual(raw.dengue.pico_fechas, raw.dengue.pico_fechas_en),
      seriesNote: raw.dengue.serie,
      year: raw.dengue.anio,
      totals: bilingual(raw.dengue.totales, raw.dengue.totales_en),
      source: bilingual(raw.dengue.fuente_corta, raw.dengue.fuente_corta_en),
      completeThroughWeek: raw.dengue.completas_hasta,
    },
    flood: {
      summaryEs: raw.inundacion.resumen,
      eventDate: raw.inundacion.fecha_evento,
      places: raw.inundacion.lugares.map((p) => ({ name: p.nombre, lat: p.lat, lon: p.lon })),
      source: bilingual(raw.inundacion.fuente_corta, raw.inundacion.fuente_corta_en),
    },
    context: bilingual(raw.contexto, raw.contexto_en),
  };
}

export function loadValidation2023(): Validation2023 {
  const raw = readJsonFile<{
    dengue: {
      semanas: number[];
      casos: (number | null)[];
      casos_departamento: (number | null)[];
      pico_se: number;
      pico_fechas: string;
      pico_fechas_en: string;
      serie: string;
      fuente_corta: string;
      fuente_corta_en: string;
    };
    inundacion: RawPlaceList & { fuente_corta: string; fuente_corta_en: string };
  }>("validacion-2023.json");
  return {
    dengue: {
      weeks: raw.dengue.semanas,
      cases: raw.dengue.casos,
      departmentCases: raw.dengue.casos_departamento,
      peakWeek: raw.dengue.pico_se,
      peakDates: bilingual(raw.dengue.pico_fechas, raw.dengue.pico_fechas_en),
      seriesNote: raw.dengue.serie,
      source: bilingual(raw.dengue.fuente_corta, raw.dengue.fuente_corta_en),
    },
    flood: {
      places: raw.inundacion.lugares.map((p) => ({ name: p.nombre, lat: p.lat, lon: p.lon })),
      source: bilingual(raw.inundacion.fuente_corta, raw.inundacion.fuente_corta_en),
    },
  };
}

// ---------------------------------------------------------------- seed reports

const SEED_TYPES: Record<string, ReportType> = { charco: "water", recipientes: "containers", seco: "dried" };

/** The 35 reports taken from the news. Copied into the runtime reports file on the first run. */
export function loadSeedReports(): Report[] {
  const reports: Report[] = [];
  for (const line of readText("reports-seed.jsonl").split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    const r = JSON.parse(line) as {
      id: string;
      tipo: string;
      lat: number;
      lon: number;
      fecha: string;
      recibido: string;
      origen: string;
      fuente_url?: string;
      nota?: string;
      profundidad_cm?: number | null;
      profundidad_aprox?: boolean;
    };
    const type = SEED_TYPES[r.tipo];
    if (!type) continue;
    reports.push({
      id: r.id,
      type,
      lat: r.lat,
      lon: r.lon,
      date: r.fecha,
      receivedAt: r.recibido,
      origin: (r.origen as ReportOrigin) ?? "noticia",
      depthCm: type === "water" ? (r.profundidad_cm ?? null) : null,
      approxDepth: Boolean(r.profundidad_aprox),
      containers: [],
      photo: null,
      sourceUrl: r.fuente_url ?? null,
      note: r.nota ?? "",
      precision: null,
      approxLocation: false,
      fromBrigade: false,
    });
  }
  return reports;
}
