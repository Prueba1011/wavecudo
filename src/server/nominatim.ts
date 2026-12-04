// Every server call to Nominatim goes through this queue: at least 1 second between calls and a generic User-Agent (its usage policy).
const GAP_MS = 1_100;
let last = 0;
let chain: Promise<unknown> = Promise.resolve();

/** Fetches a Nominatim URL in turn. Returns the parsed JSON, or null when the call fails. */
export function nominatimQueue<T>(url: string): Promise<T | null> {
  // a stub on this machine (the tests) has no usage policy to respect
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url);
  const run = async (): Promise<T | null> => {
    const wait = local ? 0 : last + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    try {
      const response = await fetch(url, { headers: { "user-agent": "wavecudo/0.2.0" }, signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return null;
      return (await response.json()) as T;
    } catch {
      return null;
    }
  };
  const next = chain.then(run, run);
  chain = next.catch(() => undefined);
  return next;
}
