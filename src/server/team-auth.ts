// "Team only" routes: the caller sends the team key (TEAM_KEY, header x-team-key) or comes from the server machine itself.
import { sameSecret } from "./brigade-code";
import { clientAddress, fail, isLoopback } from "./http";

export const TEAM_KEY_HEADER = "x-team-key";

/** Null when the caller is the team, else the answer to send: 401 without a key, 403 with a wrong one. */
export function requireTeam(request: Request): Response | null {
  const expected = process.env.TEAM_KEY?.trim() ?? "";
  const given = request.headers.get(TEAM_KEY_HEADER);
  if (given !== null && expected.length > 0 && sameSecret(given, expected)) return null;
  if (isLoopback(clientAddress(request))) return null;
  if (given === null || given.length === 0) return fail(401, "Esta acción es solo para el equipo de salud: falta la clave.");
  return fail(403, "La clave del equipo no es correcta.");
}
