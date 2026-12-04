// Firecrawl credits per Lima month, kept in credits.json in the data folder (private).
import { limaDate } from "../../model/calendar";
import { DEFAULT_MONTHLY_CAP } from "../../model/news-limits";
import { dataPath, readJson, writeJson } from "../data-dir";

export interface Credits {
  month: string;
  used: number;
  calls: number;
}

function file(): string {
  return dataPath("credits.json");
}

export function monthlyCap(): number {
  const v = Number(process.env.FIRECRAWL_MONTHLY_CAP?.trim());
  return Number.isFinite(v) && v > 0 ? v : DEFAULT_MONTHLY_CAP;
}

export function readCredits(now = Date.now()): Credits {
  const month = limaDate(now).slice(0, 7);
  const saved = readJson<Credits>(file());
  return saved && saved.month === month ? saved : { month, used: 0, calls: 0 };
}

export function addCredits(n: number, now = Date.now()): Credits {
  const c = readCredits(now);
  const next = { month: c.month, used: Math.round((c.used + n) * 10) / 10, calls: c.calls + 1 };
  writeJson(file(), next);
  return next;
}

export function creditsView(now = Date.now()): { month: string; used: number; cap: number; remaining: number } {
  const c = readCredits(now);
  const cap = monthlyCap();
  return { month: c.month, used: c.used, cap, remaining: Math.max(0, Math.round((cap - c.used) * 10) / 10) };
}
