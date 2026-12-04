// The team key lives only on the team's own devices. It is sent as the x-team-key header, and only to this server.
const KEY = "wavecudo.teamKey";
export const TEAM_HEADER = "x-team-key";

export function savedTeamKey(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveTeamKey(key: string): void {
  try {
    localStorage.setItem(KEY, key);
  } catch {
    // the key is then asked for again next time
  }
}

export function forgetTeamKey(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to forget
  }
}

/** A request with the team key, when there is one. */
export async function teamFetch(url: string, init: RequestInit = {}, key: string = savedTeamKey()): Promise<Response> {
  const headers = new Headers(init.headers);
  if (key) headers.set(TEAM_HEADER, key);
  return fetch(url, { ...init, headers, cache: "no-store", signal: init.signal ?? AbortSignal.timeout(15_000) });
}

export type TeamAccess = { state: "checking" } | { state: "team"; code: string } | { state: "signin"; wrong: boolean };

/** Asks the server whether this device is the team, and for the brigade code. 401 and 403 both mean "not yet"; a 403 also forgets the saved key. */
export async function checkTeam(key: string = savedTeamKey()): Promise<TeamAccess> {
  // Without a key the server answers 401, which the browser prints as a console error, so the team signs in first.
  if (!key) return { state: "signin", wrong: false };
  try {
    const response = await teamFetch("/api/brigade-code", {}, key);
    if (response.ok) {
      const body = (await response.json()) as { code: string };
      return { state: "team", code: body.code };
    }
    if (response.status === 403) forgetTeamKey();
    return { state: "signin", wrong: response.status === 403 };
  } catch {
    return { state: "signin", wrong: false };
  }
}
