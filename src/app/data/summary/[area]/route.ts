import fs from "node:fs";
import { file as fileResponse, notFound } from "../../../../server/http";
import { summaryFile } from "../../../../server/public-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function serve(params: Promise<{ area: string }>, head: boolean): Promise<Response> {
  const { area } = await params;
  const found = summaryFile(area);
  if (!found) return notFound();
  return fileResponse(head ? null : fs.readFileSync(found.file), found.contentType);
}

export async function GET(_request: Request, context: { params: Promise<{ area: string }> }): Promise<Response> {
  return serve(context.params, false);
}

export async function HEAD(_request: Request, context: { params: Promise<{ area: string }> }): Promise<Response> {
  return serve(context.params, true);
}