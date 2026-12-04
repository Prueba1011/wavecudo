// The limits of one news search run, shared by the server and the team page (BRIEF.md section 9).
export const SEARCH_QUERIES = 3;
export const SEARCH_LIMIT = 10;
/** Estimated credits of one search when Firecrawl does not say: 2 per 10 results. */
export const SEARCH_CREDITS_PER_10 = 2;
export const MAX_READS_PER_RUN = 4;
/** Estimated credits of one JSON read when Firecrawl does not say. */
export const READ_CREDITS = 5;
export const DEFAULT_MONTHLY_CAP = 900;
export const MAX_SEEN_URLS = 2000;

/** Most credits one run can spend: 3 × 2 + 4 × 5 = 26. */
export const MAX_RUN_CREDITS = SEARCH_QUERIES * SEARCH_CREDITS_PER_10 * (SEARCH_LIMIT / 10) + MAX_READS_PER_RUN * READ_CREDITS;
