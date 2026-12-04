// Parses an Open-Meteo response into the model's weather series. Pure code, also used by the 3D page.
import type { Weather } from "./types";

interface OpenMeteoResponse {
  daily?: {
    time?: string[];
    precipitation_sum?: (number | null)[];
    temperature_2m_mean?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    et0_fao_evapotranspiration?: (number | null)[];
  };
  hourly?: {
    time?: string[];
    precipitation?: (number | null)[];
  };
}

function numberOr(value: number | null | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Turns the `respuesta` of a stored weather file, or a live API response, into a Weather. Throws a Spanish message when the data is unusable. */
export function parseOpenMeteo(
  response: unknown,
  origin: Weather["origin"],
  fetchedOn: string | null,
): Weather {
  const r = response as OpenMeteoResponse;
  const daily = r?.daily;
  if (!daily?.time || !daily.precipitation_sum) {
    throw new Error("El pronóstico de lluvia no trae datos diarios.");
  }
  const dates = daily.time.map((t) => t.slice(0, 10));
  const days = dates.length;
  const rainMm = dates.map((_, i) => numberOr(daily.precipitation_sum?.[i], 0));
  const meanTemp = dates.map((_, i) => {
    const mean = daily.temperature_2m_mean?.[i];
    if (typeof mean === "number" && Number.isFinite(mean)) return mean;
    const hi = daily.temperature_2m_max?.[i];
    const lo = daily.temperature_2m_min?.[i];
    if (typeof hi === "number" && typeof lo === "number") return (hi + lo) / 2;
    return 26;
  });
  const et0Mm = dates.map((_, i) => numberOr(daily.et0_fao_evapotranspiration?.[i], 0));

  // Hourly rain is used only when it covers whole days in the same order; otherwise each day's rain is spread as daily / 24.
  let hourlyMm: Float32Array | null = null;
  const hourly = r.hourly?.precipitation;
  const hourlyTime = r.hourly?.time;
  if (hourly && hourlyTime && hourly.length === days * 24 && hourlyTime[0]?.slice(0, 10) === dates[0]) {
    hourlyMm = new Float32Array(days * 24);
    for (let i = 0; i < hourly.length; i++) hourlyMm[i] = numberOr(hourly[i], 0);
  }
  return { dates, rainMm, meanTemp, et0Mm, hourlyMm, origin, fetchedOn };
}
