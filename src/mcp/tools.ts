// The six read-only tools (BRIEF.md section 10). Descriptions are English for the assistant's model; `idioma` changes only the answers.
import { daysBetween } from "../model/calendar";
import type { Lang, ReportSummary, Summary, ZoneSummary } from "../model/types";
import { confidence, levelText, pick, simple } from "./format";
import { zoneAt, zoneOfPlace } from "./place-lookup";
import { summaryFor, ToolInputError } from "./summary-access";

type Args = Record<string, unknown>;
type Answer = Record<string, unknown>;

interface JsonSchema {
  type: "object";
  properties: Record<string, Record<string, unknown>>;
  additionalProperties: false;
}

export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: { readOnlyHint: true; destructiveHint: false; idempotentHint: true; openWorldHint: false };
}

interface Tool extends ToolDefinition {
  run: (summary: Summary, args: Args, lang: Lang) => Promise<Answer> | Answer;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const ZONE_PATTERN = "^[A-Ha-h][1-8]$";

const COMMON: JsonSchema["properties"] = {
  area: { type: "string", pattern: "^b-?\\d+_-?\\d+$", description: "City block to read (default b0_0, central Piura). The blocks are listed at GET /api/areas." },
  idioma: { type: "string", enum: ["es", "en"], description: "Language of the text fields of the answer: es (default) or en." },
};

function schema(properties: JsonSchema["properties"]): JsonSchema {
  return { type: "object", properties: { ...properties, ...COMMON }, additionalProperties: false };
}

// ---------- input checks: each failure is an "Error: …" text in the chosen language ----------

const say = (lang: Lang, es: string, en: string): string => (lang === "en" ? en : es);

function integerIn(args: Args, key: string, min: number, max: number, fallback: number, lang: Lang): number {
  const value = args[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new ToolInputError(say(lang, `${key} debe ser un entero de ${min} a ${max}`, `${key} must be an integer from ${min} to ${max}`));
  }
  return value;
}

function textOf(args: Args, key: string, lang: Lang): string | undefined {
  const value = args[key];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new ToolInputError(say(lang, `${key} debe ser texto`, `${key} must be text`));
  return value;
}

function zoneOf(args: Args, lang: Lang): string | undefined {
  const value = textOf(args, "zone", lang);
  if (value === undefined) return undefined;
  if (!new RegExp(ZONE_PATTERN).test(value)) throw new ToolInputError(say(lang, "zone va de A1 a H8", "zone goes from A1 to H8"));
  return value.toUpperCase();
}

function oneOf<T extends string>(args: Args, key: string, allowed: Record<string, T>, lang: Lang): T | undefined {
  const value = textOf(args, key, lang);
  if (value === undefined) return undefined;
  const found = allowed[value.toLowerCase()];
  if (!found) {
    const list = Object.keys(allowed).join(", ");
    throw new ToolInputError(say(lang, `${key} debe ser uno de: ${list}`, `${key} must be one of: ${list}`));
  }
  return found;
}

// ---------- shared pieces ----------

const ranked = (summary: Summary): ZoneSummary[] => [...summary.zones].sort((a, b) => a.priority.rank - b.priority.rank);

function statusText(report: ReportSummary, today: string, lang: Lang): string {
  const age = Math.max(0, daysBetween(report.date, today));
  switch (report.status) {
    case "in_doubt":
      return say(lang, "En duda: después dijeron que se secó", "In doubt: later someone said it dried up");
    case "expired":
      return say(lang, `Vencido: es de hace ${age} días`, `Expired: ${age} days old`);
    case "confirmed":
      return report.fromBrigade
        ? say(lang, "Confirmado por la brigada", "Confirmed by the health brigade")
        : say(lang, "Confirmado: otro reporte dice lo mismo", "Confirmed: another report says the same");
    default: {
      const left = report.expiresInDays;
      if (left === null) return say(lang, "Sin verificar", "Not verified");
      return say(lang, `Sin verificar · vence en ${left} día${left === 1 ? "" : "s"}`, `Not verified · expires in ${left} day${left === 1 ? "" : "s"}`);
    }
  }
}

const REPORT_TYPES = { water: "water", containers: "containers", dried: "dried", charco: "water", recipientes: "containers", seco: "dried" } as const;
const PLACE_KINDS = { school: "school", health: "health", university: "university", market: "market" } as const;

// ---------- the six tools ----------

const zoneForecast: Tool = {
  name: "zone_forecast",
  title: "Zone forecast",
  description:
    "How one zone of Piura is today and what is coming: standing water, the mosquito level for the next 2 weeks, the priority rank and what to do. " +
    "Give a zone code (A1 to H8), or coordinates (lat and lon), or a place name (street, school or landmark).",
  inputSchema: schema({
    zone: { type: "string", pattern: ZONE_PATTERN, description: "Zone code from A1 to H8, any case." },
    lat: { type: "number", description: "Latitude of a point inside the block." },
    lon: { type: "number", description: "Longitude of a point inside the block." },
    place: { type: "string", description: 'Street, neighborhood, school or landmark, for example "Plaza de Armas".' },
  }),
  annotations: READ_ONLY,
  async run(summary, args, lang) {
    let id = zoneOf(args, lang);
    if (!id && args.lat !== undefined && args.lon !== undefined) {
      if (typeof args.lat !== "number" || typeof args.lon !== "number") throw new ToolInputError(say(lang, "lat y lon deben ser números", "lat and lon must be numbers"));
      id = zoneAt(summary, args.lat, args.lon) ?? undefined;
      if (!id) {
        const { north, south, west, east } = summary.area;
        return {
          error: say(lang, "Ese punto está fuera del bloque calculado.", "That point is outside the modeled block."),
          bounds: { north, south, west, east },
        };
      }
    }
    if (!id) {
      const place = textOf(args, "place", lang);
      if (!place) throw new ToolInputError(say(lang, "falta zone, lat y lon, o place", "give zone, lat and lon, or place"));
      id = (await zoneOfPlace(summary, place)) ?? undefined;
      if (!id) return { error: say(lang, "No encontré ese lugar dentro del área calculada.", "I could not find that place inside the modeled area.") };
    }
    const z = summary.zones.find((zone) => zone.id === id);
    if (!z) return { error: say(lang, "Esa zona no está en el área calculada.", "That zone is not in the modeled area.") };
    const reports = summary.reports.filter((r) => r.zone === z.id).length;
    return {
      zone: z.id,
      referencePlace: z.referencePlace,
      district: z.district,
      date: summary.today,
      water: {
        hectaresToday: z.hectaresByDay[summary.days.todayIndex] ?? 0,
        deepestCmToday: z.deepestCmToday,
        deepestCmNext7Days: z.deepestCmNext7,
        daysInARow: z.daysInARow,
      },
      mosquitoes: { level: z.alert.level, levelText: levelText(z.alert.level, lang), peakDate: z.alert.peakDate },
      priority: {
        rank: z.priority.rank,
        of: summary.zones.length,
        reasons: z.priority.reasons.map((r) => pick(r, lang)),
        action: pick(z.priority.action, lang),
      },
      exposedPlaces: z.exposedPlaces.length,
      reports,
      confidence: confidence(summary, lang),
    };
  },
};

const weeklyPriorities: Tool = {
  name: "weekly_priorities",
  title: "This week's priorities",
  description:
    "The zones the health team should attend first this week (mosquito level first, then water, people and reports), with the reasons and the suggested action.",
  inputSchema: schema({
    limit: { type: "integer", minimum: 1, maximum: 20, default: 5, description: "How many zones to return, 1 to 20 (default 5)." },
    district: { type: "string", description: "Only zones of this district: Piura, Castilla or Veintiseis de Octubre (case and accents are ignored)." },
  }),
  annotations: READ_ONLY,
  run(summary, args, lang) {
    const limit = integerIn(args, "limit", 1, 20, 5, lang);
    const district = simple(textOf(args, "district", lang));
    const zones = ranked(summary)
      .filter((z) => !district || simple(z.district) === district)
      .slice(0, limit);
    return {
      date: summary.today,
      cityMosquitoPeak: summary.forecast.mosquitoPeak,
      firstCaseWeek: summary.forecast.casesStartWeek,
      zones: zones.map((z) => ({
        zone: z.id,
        referencePlace: z.referencePlace,
        district: z.district,
        level: z.alert.level,
        levelText: levelText(z.alert.level, lang),
        peakDate: z.alert.peakDate,
        deepestCmToday: z.deepestCmToday,
        reasons: z.priority.reasons.map((r) => pick(r, lang)),
        action: pick(z.priority.action, lang),
      })),
      confidence: confidence(summary, lang),
    };
  },
};

const placesAtRisk: Tool = {
  name: "places_at_risk",
  title: "Places at risk",
  description:
    "Schools, health centers, universities and markets with water or hatching mosquitoes nearby within the next 2 weeks, most people first, with the press link when the press reported them flooded.",
  inputSchema: schema({
    type: { type: "string", enum: ["school", "health", "university", "market"], description: "Kind of place." },
    zone: { type: "string", pattern: ZONE_PATTERN, description: "Only places of this zone, A1 to H8." },
    limit: { type: "integer", minimum: 1, maximum: 50, default: 10, description: "How many places to return, 1 to 50 (default 10)." },
  }),
  annotations: READ_ONLY,
  run(summary, args, lang) {
    const kind = oneOf(args, "type", PLACE_KINDS, lang);
    const zone = zoneOf(args, lang);
    const limit = integerIn(args, "limit", 1, 50, 10, lang);
    const places = summary.zones
      .filter((z) => !zone || z.id === zone)
      .flatMap((z) => z.exposedPlaces)
      .filter((p) => !kind || p.kind === kind)
      .sort((a, b) => b.people - a.people);
    return {
      total: places.length,
      places: places.slice(0, limit).map((p) => ({
        name: p.name,
        kind: p.kind,
        people: p.people,
        zone: p.zone,
        waterNearby: p.waterNearby,
        mosquitoesNearby: p.mosquitoesNearby,
        from: p.from,
        pressUrl: p.pressUrl,
      })),
      date: summary.today,
      confidence: confidence(summary, lang),
    };
  },
};

const recentReports: Tool = {
  name: "recent_reports",
  title: "Recent reports",
  description:
    "Water reports from residents, health brigades and the news, newest first, with their status (confirmed, not verified, in doubt, expired).",
  inputSchema: schema({
    zone: { type: "string", pattern: ZONE_PATTERN, description: "Only reports of this zone, A1 to H8." },
    days: { type: "integer", minimum: 1, maximum: 30, default: 3, description: "Reports of the last N days, 1 to 30 (default 3)." },
    type: { type: "string", enum: ["water", "containers", "dried", "charco", "recipientes", "seco"], description: "Kind of report: water, containers or dried." },
  }),
  annotations: READ_ONLY,
  run(summary, args, lang) {
    const zone = zoneOf(args, lang);
    const days = integerIn(args, "days", 1, 30, 3, lang);
    const type = oneOf(args, "type", REPORT_TYPES, lang);
    const list = summary.reports
      .filter((r) => (!zone || r.zone === zone) && (!type || r.type === type))
      .filter((r) => {
        const age = daysBetween(r.date, summary.today);
        return age >= 0 && age <= days;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return {
      total: list.length,
      reports: list.slice(0, 20).map((r) => ({
        date: r.date,
        zone: r.zone,
        type: r.type,
        depthCm: r.approxDepth ? null : r.depthCm,
        origin: r.origin,
        status: r.status,
        statusText: statusText(r, summary.today, lang),
        note: r.note,
        sourceUrl: r.sourceUrl,
      })),
    };
  },
};

const modelAccuracy: Tool = {
  name: "model_accuracy",
  title: "How accurate the model is",
  description:
    "How often the model is right, measured fairly (reports it never saw, blind basins, the 2023 flood), and where it fails. Use it to quote a forecast honestly.",
  inputSchema: schema({}),
  annotations: READ_ONLY,
  run(summary, _args, lang) {
    const m = summary.measurement;
    const r = summary.replay2023;
    return {
      date: summary.today,
      hits: {
        alone: m.hitsAlone,
        withEarlierReports: m.hitsWithReports,
        judged: m.judged,
        falseAlarms: m.falseAlarmsAlone,
        missed: m.missedAlone,
      },
      pressPlaces: { wet: m.pressWet, total: m.pressTotal },
      auc: {
        value: m.basinAuc,
        basins: m.basinCount,
        meaning: say(lang, "0,5 = igual que el azar; 1 = perfecto", "0.5 = same as chance; 1 = perfect"),
      },
      replay2023: r
        ? {
            warningDate: r.warningDate,
            warningWeek: r.warningWeek,
            weeksOfWarning: r.weeksOfWarning,
            modelPeakWeek: r.modelPeakWeek,
            realPeakWeek: r.realPeakWeek,
            basinAuc: r.basinAuc,
            pressPlaces: { wet: r.pressWet, total: r.pressTotal },
          }
        : null,
      whereItFails:
        lang === "en"
          ? [
              "short street floods downtown (30 m terrain)",
              "pumping: only a few sites, flow rates partly assumed",
              "satellite radar barely sees water between houses",
            ]
          : [
              "aniegos cortos del centro (relieve de 30 m)",
              "bombeo: pocos sitios, caudales en parte supuestos",
              "el radar satelital casi no ve agua entre las casas",
            ],
      forecastToCheck: {
        mosquitoPeak: summary.forecast.mosquitoPeak,
        casesStart: summary.forecast.casesStart,
        casesStartWeek: summary.forecast.casesStartWeek,
      },
    };
  },
};

const sources: Tool = {
  name: "sources",
  title: "Data sources",
  description: "Where each piece of data comes from and under what license.",
  inputSchema: schema({}),
  annotations: READ_ONLY,
  run(summary, _args, lang) {
    const used = (es: string, en: string): string => say(lang, es, en);
    return {
      sources: [
        { name: "Open-Meteo", used: pick(summary.rain.source, lang), url: "https://open-meteo.com", license: "CC BY 4.0" },
        {
          name: "FABDEM V1-2",
          used: used("relieve sin edificios ni árboles (Copernicus GLO-30), celdas de 30 m", "terrain without buildings or trees (Copernicus GLO-30), 30 m cells"),
          url: "https://doi.org/10.5523/bris.s5hqmjcdj8yo2ibzi9b4ew3sn",
          license: "CC BY-NC-SA 4.0",
        },
        {
          name: "Mordecai et al. 2017, PLOS Neglected Tropical Diseases",
          used: used("rasgos de Aedes aegypti según la temperatura", "Aedes aegypti traits by temperature"),
          url: "https://doi.org/10.1371/journal.pntd.0005568",
          license: "CC BY 4.0",
        },
        {
          name: "Minsa, CDC Perú; DIRESA Piura",
          used: used("casos de dengue por distrito y semana", "dengue cases by district and week"),
          url: "https://www.dge.gob.pe/sala-situacional-dengue/",
          license: used("datos públicos del Estado peruano", "public data of the Peruvian state"),
        },
        { name: "MINEDU, ESCALE", used: used("colegios y alumnos", "schools and students"), url: "https://escale.minedu.gob.pe", license: used("datos abiertos", "open data") },
        { name: "SUSALUD, RENIPRESS", used: used("locales de salud", "health centers"), url: "https://www.datosabiertos.gob.pe", license: used("datos abiertos", "open data") },
        { name: "OpenStreetMap", used: used("calles, mercados y universidades", "streets, markets and universities"), url: "https://www.openstreetmap.org/copyright", license: "ODbL 1.0" },
        {
          name: "Copernicus Global Flood Monitoring (Sentinel-1)",
          used: used("pasadas de radar satelital, como observación", "satellite radar passes, as an observation"),
          url: "https://global-flood.emergency.copernicus.eu",
          license: used("uso libre con atribución a Copernicus", "free use with attribution to Copernicus"),
        },
        {
          name: used("Reportes", "Reports"),
          used: used("del público, de las brigadas y de noticias revisadas por el equipo de salud (con enlace)", "from residents, health brigades and news reviewed by the health team (with link)"),
          url: null,
          license: used("se muestran sin fotos ni datos personales", "shown without photos or personal data"),
        },
      ],
    };
  },
};

const TOOLS: Tool[] = [zoneForecast, weeklyPriorities, placesAtRisk, recentReports, modelAccuracy, sources];

export function toolDefinitions(): ToolDefinition[] {
  return TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));
}

export function hasTool(name: string): boolean {
  return TOOLS.some((t) => t.name === name);
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent?: Answer;
  isError?: boolean;
}

/** Runs a tool. A place that cannot be found gives { error } with isError; bad or unknown parameters give "Error: …" with isError. */
export async function callTool(name: string, rawArgs: unknown): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  const args: Args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? (rawArgs as Args) : {};
  const lang: Lang = args.idioma === "en" ? "en" : "es";
  try {
    if (args.idioma !== undefined && args.idioma !== "es" && args.idioma !== "en") {
      throw new ToolInputError("idioma debe ser es o en");
    }
    const unknown = Object.keys(args).filter((k) => !(k in tool.inputSchema.properties));
    if (unknown.length > 0) {
      throw new ToolInputError(say(lang, `parámetros desconocidos: ${unknown.sort().join(", ")}`, `unknown parameters: ${unknown.sort().join(", ")}`));
    }
    const summary = summaryFor(textOf(args, "area", lang), lang);
    const answer = await tool.run(summary, args, lang);
    return {
      content: [{ type: "text", text: JSON.stringify(answer) }],
      structuredContent: answer,
      ...("error" in answer ? { isError: true } : {}),
    };
  } catch (error) {
    if (error instanceof ToolInputError) return { content: [{ type: "text", text: `Error: ${error.message}` }], isError: true };
    throw error;
  }
}
