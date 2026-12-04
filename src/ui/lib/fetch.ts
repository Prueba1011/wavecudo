// Fetches with a timeout and a few retries (BRIEF.md section 6: "fetches have a timeout and retry").
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function fetchJson<T>(url: string, options: { timeoutMs?: number; retries?: number; init?: RequestInit } = {}): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const retries = options.retries ?? 2;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { ...options.init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) {
        // a missing file will not appear by trying again
        if (response.status === 404) throw new HttpError(404, "not found");
        throw new HttpError(response.status, `HTTP ${response.status}`);
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (error instanceof HttpError && error.status === 404) throw error;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastError;
}