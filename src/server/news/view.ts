// What GET /api/news answers to the team: the candidates (unmarked first), the credits, the last search and whether one runs.
import { MAX_RUN_CREDITS } from "../../model/news-limits";
import { readCandidates, sortForReview } from "./candidates";
import { creditsView } from "./credits";
import { firecrawlReady } from "./firecrawl";
import { readNewsState, searchRunning } from "./run";

export function newsView() {
  const candidates = sortForReview(readCandidates());
  return {
    searchOn: firecrawlReady(),
    running: searchRunning(),
    candidates,
    waiting: candidates.filter((c) => c.status === "pending").length,
    credits: creditsView(),
    maxRunCredits: MAX_RUN_CREDITS,
    lastSearch: readNewsState().lastSearch,
  };
}
