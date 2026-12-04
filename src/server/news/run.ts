// One news search run (BRIEF.md section 9): credits check, the three searches, the filter, at most 4 reads, locate, marks, merge.
// One run at a time per server; the daily run starts at the first check at or after 7:00 Lima.
import crypto from "node:crypto";
import { limaClock } from "../../model/calendar";
import { MAX_READS_PER_RUN, READ_CREDITS, SEARCH_CREDITS_PER_10 } from "../../model/news-limits";
import { dataPath, readJson, writeJson } from "../data-dir";
import { offline, today } from "../env";
import { readReports } from "../reports-store";
import { mergeNew, readSeen, writeSeen, type Candidate } from "./candidates";
import { addCredits, monthlyCap, readCredits } from "./credits";
import { keepArticle, QUERIES } from "./extract";
import { FirecrawlError, firecrawlReady, scrape, search, type SearchResult } from "./firecrawl";
import { locate } from "./locate";
import { marksFor } from "./marks";

export type Period = "qdr:d" | "qdr:w";

export interface SearchSummary {
  at: string;
  period: Period;
  ok: boolean;
  error: string | null;
  articlesFound: number;
  articlesRead: number;
  newCandidates: number;
  creditsSpent: number;
}

interface NewsState {
  lastDailyDate: string | null;
  lastSearch: SearchSummary | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __wavecudoNewsRun: Promise<SearchSummary> | null | undefined;
}

const stateFile = () => dataPath("news-state.json");

export function readNewsState(): NewsState {
  return readJson<NewsState>(stateFile()) ?? { lastDailyDate: null, lastSearch: null };
}

function saveState(change: Partial<NewsState>): void {
  writeJson(stateFile(), { ...readNewsState(), ...change });
}

export function searchRunning(): boolean {
  return Boolean(globalThis.__wavecudoNewsRun);
}

/** Starts a run unless one is running. Returns false when one was already running. */
export function startSearch(period: Period): boolean {
  if (globalThis.__wavecudoNewsRun) return false;
  const run = runSearch(period)
    .catch((error: unknown): SearchSummary => ({
      at: new Date().toISOString(),
      period,
      ok: false,
      error: error instanceof FirecrawlError ? "El servicio de búsqueda de noticias no respondió. Intente más tarde." : (error as Error).message,
      articlesFound: 0,
      articlesRead: 0,
      newCandidates: 0,
      creditsSpent: 0,
    }))
    .then((summary) => {
      saveState({ lastSearch: summary });
      return summary;
    })
    .finally(() => {
      globalThis.__wavecudoNewsRun = null;
    });
  globalThis.__wavecudoNewsRun = run;
  return true;
}

/** Waits for the running search, if any (tests use it through the routes). */
export function runningSearch(): Promise<SearchSummary> | null {
  return globalThis.__wavecudoNewsRun ?? null;
}

const estimateSearch = (n: number): number => SEARCH_CREDITS_PER_10 * Math.max(1, Math.ceil(n / 10));

export async function runSearch(period: Period): Promise<SearchSummary> {
  const started = new Date().toISOString();
  const result: SearchSummary = { at: started, period, ok: true, error: null, articlesFound: 0, articlesRead: 0, newCandidates: 0, creditsSpent: 0 };
  const cap = monthlyCap();
  if (readCredits().used >= cap) return { ...result, ok: false, error: `Se llegó al tope de ${cap} créditos de este mes.` };

  const spend = (n: number) => {
    addCredits(n);
    result.creditsSpent = Math.round((result.creditsSpent + n) * 10) / 10;
  };

  // 1. the three searches (they can pass the cap by a few credits)
  const seen = readSeen();
  const seenSet = new Set(seen);
  const fresh: SearchResult[] = [];
  for (const q of QUERIES) {
    const answer = await search(q, period);
    spend(answer.creditsUsed ?? estimateSearch(answer.results.length));
    for (const r of answer.results) {
      if (seenSet.has(r.url) || fresh.some((f) => f.url === r.url)) continue;
      if (keepArticle(r.title, r.summary)) fresh.push(r);
    }
  }
  result.articlesFound = fresh.length;

  // 2. read at most 4 new articles while 5 more credits fit under the cap
  const reports = readReports();
  const found: Candidate[] = [];
  for (const article of fresh.slice(0, MAX_READS_PER_RUN)) {
    if (readCredits().used + READ_CREDITS > cap) break;
    seen.push(article.url);
    seenSet.add(article.url);
    let page;
    try {
      page = await scrape(article.url);
    } catch (error) {
      console.warn(`[wavecudo] news: could not read an article (${(error as Error).message})`);
      continue;
    }
    spend(page.creditsUsed ?? READ_CREDITS);
    result.articlesRead++;
    for (const p of page.places) {
      if (!p.lugar || p.distrito === "otro") continue;
      const fecha = String(p.fecha ?? page.publishedDate ?? today());
      const depth = typeof p.profundidad_cm === "number" && p.profundidad_cm >= 1 && p.profundidad_cm <= 200 ? Math.round(p.profundidad_cm) : null;
      const candidate: Candidate = {
        id: crypto.randomBytes(6).toString("hex"),
        status: "pending",
        foundAt: new Date().toISOString(),
        sourceUrl: article.url,
        title: article.title.slice(0, 200),
        place: String(p.lugar).replace(/[<>]/g, "").slice(0, 160),
        district: p.distrito ?? null,
        type: p.estado === "ya seco" ? "dried" : "water",
        date: /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : today(),
        depthCm: depth,
        quote: String(p.cita ?? "").replace(/[<>]/g, "").slice(0, 220),
        lat: null,
        lon: null,
        locatedAs: null,
        marks: [],
        reportId: null,
        decidedAt: null,
      };
      const located = await locate(candidate.place, candidate.district);
      if (located) Object.assign(candidate, located);
      candidate.marks = await marksFor(candidate, page.markdown, reports);
      found.push(candidate);
    }
  }
  writeSeen(seen);
  // 3. read the list again and merge, so the team's decisions made during the search are kept
  mergeNew(found);
  result.newCandidates = found.length;
  return result;
}

/** The daily search: once per Lima day, at the first check at or after 7:00. Off when offline or without a key. */
export function checkDailySearch(now = Date.now()): boolean {
  if (offline() || !firecrawlReady() || searchRunning()) return false;
  const clock = limaClock(now);
  if (clock.minutes < 7 * 60) return false;
  if (readNewsState().lastDailyDate === clock.date) return false;
  saveState({ lastDailyDate: clock.date });
  return startSearch("qdr:d");
}
