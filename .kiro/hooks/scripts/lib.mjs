// Shared helpers for the hook scripts in this folder.
// Hooks receive one JSON object on stdin: { hook_event_name, cwd, session_id, tool_name, tool_input }.
// Exit code 2 blocks a PreToolUse call and sends stderr to the agent as the reason.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// .kiro/hooks/scripts -> workspace root
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

export function readHookInput() {
  const raw = readStdin().trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Path relative to the workspace root, forward slashes. Null when outside it.
export function relToRoot(p) {
  if (typeof p !== "string" || !p) return null;
  const abs = path.resolve(ROOT, p);
  const rel = path.relative(ROOT, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join("/");
}

export function targetPath(toolInput) {
  if (!toolInput || typeof toolInput !== "object") return null;
  for (const key of ["path", "file_path", "filePath", "file"]) {
    if (typeof toolInput[key] === "string") return toolInput[key];
  }
  return null;
}

const SKIP_KEYS = new Set([
  "path", "file_path", "filePath", "file", "cwd", "explanation",
  "oldStr", "old_str", "oldString", "old_string",
]);

// Every string the call would write or run, without the target path and the text being replaced.
export function writtenStrings(toolInput) {
  const out = [];
  const walk = (v, key) => {
    if (typeof v === "string") {
      if (!SKIP_KEYS.has(key)) out.push(v);
    } else if (Array.isArray(v)) {
      v.forEach((x) => walk(x, key));
    } else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) walk(x, k);
    }
  };
  walk(toolInput, "");
  return out;
}

export function allStrings(toolInput) {
  const out = [];
  const walk = (v) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(toolInput);
  return out;
}

export function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

export function block(message) {
  process.stderr.write(message.trim() + "\n");
  process.exit(2);
}
