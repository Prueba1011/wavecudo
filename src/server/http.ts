// Small helpers for route handlers: JSON answers that never get cached, and the address of the caller.

const NO_CACHE = "no-cache";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": NO_CACHE, ...headers },
  });
}

/** An error answer. Server error messages are in Spanish. */
export function fail(status: number, message: string): Response {
  return json({ error: message }, status);
}

export function file(body: BodyInit | null, contentType: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": contentType, "cache-control": NO_CACHE } });
}

export function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": NO_CACHE } });
}

/** Header the server sets on every request with the address of the socket (instrumentation.ts). A client cannot send it. */
export const PEER_HEADER = "x-wavecudo-peer";

export function trustProxy(): boolean {
  return process.env.TRUST_PROXY?.trim().toLowerCase() === "true";
}

/** Address of the caller. Behind a reverse proxy (TRUST_PROXY=true) it is the first address of x-forwarded-for. */
export function clientAddress(request: Request): string {
  if (trustProxy()) {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  return request.headers.get(PEER_HEADER) || "unknown";
}

export function isLoopback(address: string): boolean {
  const a = address.replace(/^::ffff:/i, "");
  return a === "127.0.0.1" || a === "::1" || a === "localhost" || a.startsWith("127.");
}
