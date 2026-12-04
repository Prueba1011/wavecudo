import fs from "node:fs";
import { file as fileResponse, notFound } from "../../../server/http";
import { weatherFile } from "../../../server/public-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serve(head: boolean): Response {
  const found = weatherFile();
  if (!found) return notFound();
  return fileResponse(head ? null : fs.readFileSync(found.file), found.contentType);
}

export async function GET(): Promise<Response> {
  return serve(false);
}

export async function HEAD(): Promise<Response> {
  return serve(true);
}