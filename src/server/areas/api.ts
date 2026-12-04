// What GET and POST /api/areas answer: the blocks with their status and whether their terrain and summary are ready.
import fs from "node:fs";
import { dataPath } from "../data-dir";
import { blockName } from "./naming";
import { defaultName, findArea, readAreas, updateArea, type AreaEntry } from "./registry";
import { cropTerrain, terrainReady } from "./terrain-crop";

export interface AreaView extends AreaEntry {
  terrainReady: boolean;
  hasSummary: boolean;
}

export function viewOf(area: AreaEntry): AreaView {
  return { ...area, terrainReady: terrainReady(area.id), hasSummary: fs.existsSync(dataPath(`summary-${area.id}.json`)) };
}

export function listAreas(): AreaView[] {
  return readAreas().map(viewOf);
}

/** After a request: the terrain is cropped at once (the 3D page can show the block), and the block is named in the background. */
export async function prepareArea(id: string): Promise<void> {
  if (!terrainReady(id)) await cropTerrain(id);
  const area = findArea(id);
  if (!area || area.name.es !== defaultName(id).es) return;
  void blockName(area.bounds)
    .then((name) => {
      if (name) updateArea(id, { name });
    })
    .catch(() => undefined);
}
