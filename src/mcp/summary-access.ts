// The tools read only the summary of the chosen block. It is read again only when its file changes.
import fs from "node:fs";
import { dataPath } from "../server/data-dir";
import { isAreaId, MAIN_AREA, readSummary } from "../server/summary-store";
import type { Lang, Summary } from "../model/types";

const cache = new Map<string, { mtimeMs: number; summary: Summary }>();

export class ToolInputError extends Error {}

export function summaryFor(area: string | undefined, lang: Lang): Summary {
  const id = area?.trim() || MAIN_AREA;
  if (!isAreaId(id)) {
    throw new ToolInputError(lang === "en" ? `invalid area "${id}" (example: b0_0)` : `área no válida "${id}" (ejemplo: b0_0)`);
  }
  const file = dataPath(`summary-${id}.json`);
  let mtimeMs: number;
  try {
    mtimeMs = fs.statSync(file).mtimeMs;
  } catch {
    throw new ToolInputError(
      lang === "en" ? `the block ${id} is not modeled yet` : `el bloque ${id} todavía no está calculado`,
    );
  }
  const hit = cache.get(id);
  if (hit && hit.mtimeMs === mtimeMs) return hit.summary;
  const summary = readSummary(id);
  if (!summary) throw new ToolInputError(lang === "en" ? `the block ${id} is not modeled yet` : `el bloque ${id} todavía no está calculado`);
  cache.set(id, { mtimeMs, summary });
  return summary;
}
