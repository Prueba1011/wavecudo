// Picks the language for the first render on the server.
import { cookies, headers } from "next/headers";
import type { Lang } from "@/model/types";
import { LANG_COOKIE } from "./constants";

export async function resolveLang(queryLang?: string | string[]): Promise<Lang> {
  const asked = Array.isArray(queryLang) ? queryLang[0] : queryLang;
  if (asked === "es" || asked === "en") return asked;
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  if (saved === "es" || saved === "en") return saved;
  const header = (await headers()).get("accept-language") ?? "";
  const first = header.split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("en") ? "en" : "es";
}