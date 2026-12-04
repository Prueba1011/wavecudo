// Files in the data folder: atomic writes, JSON and JSONL helpers.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { dataDir } from "./env";

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/** Writes a file so a reader sees the old content or the new content, never half of it: temp file in the same folder, then rename. */
export function writeAtomic(file: string, content: string | Uint8Array): void {
  ensureDir(path.dirname(file));
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomBytes(4).toString("hex")}.tmp`);
  try {
    fs.writeFileSync(temp, content);
    fs.renameSync(temp, file);
  } catch (error) {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      // nothing to clean up
    }
    throw error;
  }
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function writeJson(file: string, value: unknown): void {
  writeAtomic(file, JSON.stringify(value));
}

export function readJsonl<T>(file: string): T[] {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const items: T[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    items.push(JSON.parse(line) as T);
  }
  return items;
}

export function writeJsonl(file: string, items: unknown[]): void {
  writeAtomic(file, items.map((item) => JSON.stringify(item)).join("\n") + (items.length > 0 ? "\n" : ""));
}

export function dataPath(...parts: string[]): string {
  return path.join(dataDir(), ...parts);
}
