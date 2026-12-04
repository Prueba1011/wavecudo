// In-memory sliding window per bucket and address. It resets when the server restarts, which is fine for this use.
const hits = new Map<string, number[]>();

/** How many times this key was counted inside the window. */
export function count(bucket: string, key: string, windowMs: number, now = Date.now()): number {
  const id = `${bucket}|${key}`;
  const list = (hits.get(id) ?? []).filter((t) => now - t < windowMs);
  hits.set(id, list);
  return list.length;
}

/** Counts one use. */
export function record(bucket: string, key: string, now = Date.now()): void {
  const id = `${bucket}|${key}`;
  const list = hits.get(id) ?? [];
  list.push(now);
  hits.set(id, list);
}

/** True when the key is still under the limit. */
export function allowed(bucket: string, key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  return count(bucket, key, windowMs, now) < limit;
}
