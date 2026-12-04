import fs from "node:fs";
import { file as fileResponse, notFound } from "../../../../server/http";
import { terrainPath, terrainReady } from "../../../../server/areas/terrain-crop";
import { isAreaId } from "../../../../server/summary-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The terrain of a block (format of relieve-fabdem.json), once it has been cropped. */
async function serve(params: Promise<{ area: string }>, head: boolean): Promise<Response> {
  const { area } = await params;
  if (!isAreaId(area) || !terrainReady(area)) return notFound();
  return fileResponse(head ? null : fs.readFileSync(terrainPath(area)), "application/json");
}

export async function GET(_request: Request, context: { params: Promise<{ area: string }> }): Promise<Response> {
  return serve(context.params, false);
}

export async function HEAD(_request: Request, context: { params: Promise<{ area: string }> }): Promise<Response> {
  return serve(context.params, true);
}
