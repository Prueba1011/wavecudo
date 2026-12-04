// News candidates waiting for the team's review (news-candidates.json) and the seen article URLs (news-seen.json).
// Both live in the data folder and are never served as files.
import { MAX_SEEN_URLS } from "../../model/news-limits";
import { dataPath, readJson, writeJson } from "../data-dir";

export type CandidateStatus = "pending" | "approved" | "hidden";

export interface Mark {
  code: "outside_area" | "other_city" | "other_district" | "vague" | "not_in_text" | "quote_not_literal" | "from_video" | "not_on_map" | "already_reported";
  es: string;
  en: string;
}

export interface Candidate {
  id: string;
  status: CandidateStatus;
  foundAt: string;
  sourceUrl: string;
  title: string;
  place: string;
  district: string | null;
  type: "water" | "dried";
  date: string;
  depthCm: number | null;
  quote: string;
  lat: number | null;
  lon: number | null;
  /** How Nominatim found it ("crossing", "first street", "street or place"), or null when unlocated. */
  locatedAs: string | null;
  marks: Mark[];
  reportId: string | null;
  decidedAt: string | null;
}

const candidatesFile = () => dataPath("news-candidates.json");
const seenFile = () => dataPath("news-seen.json");

export function readCandidates(): Candidate[] {
  return readJson<{ candidates: Candidate[] }>(candidatesFile())?.candidates ?? [];
}

export function writeCandidates(list: Candidate[]): void {
  writeJson(candidatesFile(), { candidates: list });
}

/** Adds the candidates of a search to the list read again now, so decisions the team made during the search are kept. */
export function mergeNew(found: Candidate[]): Candidate[] {
  const current = readCandidates();
  const ids = new Set(current.map((c) => c.id));
  const merged = [...current, ...found.filter((c) => !ids.has(c.id))];
  writeCandidates(merged);
  return merged;
}

export function readSeen(): string[] {
  return readJson<string[]>(seenFile()) ?? [];
}

/** Keeps the newest 2,000 URLs. */
export function writeSeen(urls: string[]): void {
  writeJson(seenFile(), urls.slice(-MAX_SEEN_URLS));
}

/** Unmarked candidates first, then marked ones; inside each group, the newest first. */
export function sortForReview(list: Candidate[]): Candidate[] {
  return [...list].sort((a, b) => {
    const ma = a.marks.length > 0 ? 1 : 0;
    const mb = b.marks.length > 0 ? 1 : 0;
    if (ma !== mb) return ma - mb;
    return a.foundAt < b.foundAt ? 1 : a.foundAt > b.foundAt ? -1 : 0;
  });
}
