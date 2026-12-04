// The Firecrawl v2 client: search and scrape. The key is read from the environment here only and never logged or returned.
import { offline } from "../env";
import { SEARCH_LIMIT } from "../../model/news-limits";
import { EXTRACT_PROMPT, EXTRACT_SCHEMA } from "./extract";

export interface SearchResult {
  url: string;
  title: string;
  summary: string;
  date: string | null;
}

export interface CallCredits {
  /** Firecrawl's creditsUsed, or null when the answer does not say. */
  creditsUsed: number | null;
}

export class FirecrawlError extends Error {}

function apiUrl(): string {
  return (process.env.FIRECRAWL_API_URL?.trim() || "https://api.firecrawl.dev").replace(/\/+$/, "");
}

function key(): string | null {
  return process.env.FIRECRAWL_API_KEY?.trim() || null;
}

/** True when the news search can run: a key is set, and the service is reachable (a stub address counts when offline). */
export function firecrawlReady(): boolean {
  return key() !== null && (!offline() || Boolean(process.env.FIRECRAWL_API_URL?.trim()));
}

async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const k = key();
  if (!k) throw new FirecrawlError("Falta la clave de Firecrawl.");
  let response: Response;
  try {
    response = await fetch(`${apiUrl()}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${k}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new FirecrawlError(`Firecrawl ${path}: ${(error as Error).name}`);
  }
  if (!response.ok) throw new FirecrawlError(`Firecrawl ${path}: ${response.status}`);
  return (await response.json()) as T;
}

interface RawItem {
  url?: string;
  title?: string;
  snippet?: string;
  description?: string;
  date?: string;
}

export async function search(query: string, period: "qdr:d" | "qdr:w"): Promise<{ results: SearchResult[] } & CallCredits> {
  const answer = await post<{ data?: { news?: RawItem[]; web?: RawItem[] }; creditsUsed?: number }>(
    "/v2/search",
    { query, sources: ["news"], limit: SEARCH_LIMIT, tbs: period, country: "PE", location: "Piura,Piura,Peru", timeout: 60_000 },
    90_000,
  );
  const items = [...(answer.data?.news ?? []), ...(answer.data?.web ?? [])];
  return {
    results: items
      .filter((it) => typeof it.url === "string" && /^https?:\/\//.test(it.url))
      .map((it) => ({ url: it.url!, title: String(it.title ?? ""), summary: String(it.snippet ?? it.description ?? ""), date: it.date ?? null })),
    creditsUsed: typeof answer.creditsUsed === "number" ? answer.creditsUsed : null,
  };
}

export interface ExtractedPlace {
  lugar?: string;
  distrito?: string;
  estado?: string;
  profundidad_cm?: number | null;
  fecha?: string | null;
  cita?: string;
}

export interface ScrapeResult extends CallCredits {
  markdown: string;
  places: ExtractedPlace[];
  publishedDate: string | null;
}

export async function scrape(url: string): Promise<ScrapeResult> {
  const answer = await post<{
    data?: { markdown?: string; json?: { lugares?: ExtractedPlace[]; fecha_publicacion?: string }; metadata?: Record<string, unknown> };
    creditsUsed?: number;
  }>(
    "/v2/scrape",
    { url, onlyMainContent: true, timeout: 60_000, formats: ["markdown", { type: "json", schema: EXTRACT_SCHEMA, prompt: EXTRACT_PROMPT }] },
    120_000,
  );
  const data = answer.data ?? {};
  const meta = data.metadata ?? {};
  const published = String(data.json?.fecha_publicacion ?? meta.publishedTime ?? meta["article:published_time"] ?? "").slice(0, 10);
  return {
    markdown: String(data.markdown ?? ""),
    places: Array.isArray(data.json?.lugares) ? data.json!.lugares! : [],
    publishedDate: /^\d{4}-\d{2}-\d{2}$/.test(published) ? published : null,
    creditsUsed: typeof answer.creditsUsed === "number" ? answer.creditsUsed : null,
  };
}
