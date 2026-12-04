// The daily summary of a block: one JSON file per block in the data folder, replaced atomically.
import { dataPath, readJson, writeJson } from "./data-dir";
import type { Replay2023, Summary } from "../model/types";

export const MAIN_AREA = "b0_0";

/** Block ids look like b0_0, b1_0, b0_-1. */
export function isAreaId(id: string): boolean {
  return /^b-?\d+_-?\d+$/.test(id);
}

function summaryPath(areaId: string): string {
  if (!isAreaId(areaId)) throw new Error(`Bloque no válido: ${areaId}`);
  return dataPath(`summary-${areaId}.json`);
}

export function readSummary(areaId: string = MAIN_AREA): Summary | null {
  return readJson<Summary>(summaryPath(areaId));
}

export function writeSummary(areaId: string, summary: Summary): void {
  writeJson(summaryPath(areaId), summary);
}

export function readReplay(): Replay2023 | null {
  return readJson<Replay2023>(dataPath("replay-2023.json"));
}

export function writeReplay(replay: Replay2023): void {
  writeJson(dataPath("replay-2023.json"), replay);
}
