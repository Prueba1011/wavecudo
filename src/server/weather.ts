// Weather for a calculation: the live Open-Meteo forecast with a 20 s timeout, the last saved response, or the stored backup.
import { dataPath, readJson, writeJson } from "./data-dir";
import { offline } from "./env";
import { loadWeatherBackup } from "./assets";
import { parseOpenMeteo } from "../model/weather";
import type { Weather } from "../model/types";

export const FORECAST_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=-5.195&longitude=-80.63" +
  "&daily=precipitation_sum,temperature_2m_max,temperature_2m_min,temperature_2m_mean,et0_fao_evapotranspiration" +
  "&hourly=precipitation&past_days=92&forecast_days=16&timezone=America%2FLima";

const TIMEOUT_MS = 20_000;

interface SavedWeather {
  fuente: string;
  consulta: string;
  descargado: string;
  respuesta: unknown;
}

function savedPath(): string {
  return dataPath("weather-now.json");
}

export interface LoadedWeather {
  weather: Weather;
  /** Why a fallback was used, when it was. */
  note: string | null;
}

/** Live forecast, saved to the data folder. Falls back to the last saved response, then to the backup in assets/. */
export async function loadWeather(
  options: { fetchImpl?: typeof fetch; url?: string; today?: string } = {},
): Promise<LoadedWeather> {
  let note: string | null = null;
  if (!offline()) {
    try {
      const fetchImpl = options.fetchImpl ?? fetch;
      const response = await fetchImpl(options.url ?? FORECAST_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`Open-Meteo respondió ${response.status}`);
      const body = await response.json();
      const fetchedOn = options.today ?? new Date().toISOString().slice(0, 10);
      const weather = parseOpenMeteo(body, "live", fetchedOn);
      const saved: SavedWeather = {
        fuente: "Open-Meteo Forecast API, CC BY 4.0",
        consulta: options.url ?? FORECAST_URL,
        descargado: fetchedOn,
        respuesta: body,
      };
      writeJson(savedPath(), saved);
      return { weather, note: null };
    } catch (error) {
      note = `El pronóstico en vivo falló: ${(error as Error).message}`;
    }
  }
  try {
    const saved = readJson<SavedWeather>(savedPath());
    if (saved) return { weather: parseOpenMeteo(saved.respuesta, "saved", saved.descargado ?? null), note };
  } catch {
    // an unreadable saved copy falls through to the backup
  }
  return { weather: loadWeatherBackup(), note };
}
