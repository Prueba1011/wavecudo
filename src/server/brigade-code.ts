// The brigade code: 8 random hex characters, created on the first start and kept in the data folder (.brigade), never in the repository.
import crypto from "node:crypto";
import fs from "node:fs";
import { dataPath, writeAtomic } from "./data-dir";

function codePath(): string {
  return dataPath(".brigade");
}

/** The brigade code. Creates it the first time. */
export function brigadeCode(): string {
  try {
    const existing = fs.readFileSync(codePath(), "utf8").trim();
    if (/^[0-9a-f]{8}$/.test(existing)) return existing;
  } catch {
    // not created yet
  }
  const code = crypto.randomBytes(4).toString("hex");
  writeAtomic(codePath(), code + "\n");
  return code;
}

/** Compares in constant time. */
export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  if (x.length !== y.length) {
    crypto.timingSafeEqual(x, x);
    return false;
  }
  return crypto.timingSafeEqual(x, y);
}

export function isBrigadeCode(candidate: unknown): boolean {
  return typeof candidate === "string" && candidate.length > 0 && sameSecret(candidate, brigadeCode());
}
