// Secret guard (Wavecudo).
//   node .kiro/hooks/scripts/secret-guard.mjs write   (PreToolUse on file writes and shell commands)
//     Blocks the Firecrawl key, the team key, the brigade code or a line copied from .env.local,
//     anywhere except .env.local itself.
//   node .kiro/hooks/scripts/secret-guard.mjs read    (PreToolUse on every tool)
//     Blocks reading .env.local and .brigade, so the keys never reach the chat.
// Messages never repeat a secret value.
import fs from "node:fs";
import path from "node:path";
import { ROOT, readHookInput, relToRoot, targetPath, writtenStrings, allStrings, block } from "./lib.mjs";

const mode = process.argv[2];
const ENV_LOCAL_FILE = path.join(ROOT, ".env.local");
const BRIGADE_FILES = [path.join(ROOT, ".brigade"), path.join(ROOT, "data", "runtime", ".brigade")];

const NAMED_ENV_LOCAL = /(^|[^\w])\.env(\.[\w-]+)*\.local\b|(^|[^\w])\.brigade\b/i;
const GLOB_ENV_LOCAL = /\.env[^\s"'`]*[*?]|[*?][^\s"'`]*\.local\b/i;
const WRITE_TOOLS = /^(fs_write|fs_append|str_replace|delete_file)$/;
const SHELL_TOOLS = /^(execute_pwsh|execute_bash)$/;
const READ_VERBS =
  /(^|[\s;|&(])(cat|type|gc|get-content|more|less|head|tail|sls|select-string|findstr|grep|rg|bat|copy|copy-item|cp|cpi|mv|move|move-item|xcopy|robocopy|source|import-csv|convertfrom-stringdata|dotenv|iex|invoke-expression)(?=[\s;|&)]|$)|<\s*\S*\.env|\.\s+\S*\.env|readall(text|lines|bytes)|\[io\.file\]/i;

function isEnvLocalRef(s) {
  return NAMED_ENV_LOCAL.test(s) || GLOB_ENV_LOCAL.test(s);
}

function readEnvFile(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function parseEnv(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(raw);
    if (!m || raw.trim().startsWith("#")) continue;
    let value = m[2];
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    if (value) out.push({ name: m[1], value });
  }
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function secretFindings(content) {
  const found = [];
  const local = parseEnv(readEnvFile(ENV_LOCAL_FILE));
  const example = new Set(parseEnv(readEnvFile(path.join(ROOT, ".env.example"))).map((e) => `${e.name}=${e.value}`));
  for (const { name, value } of local) {
    const secretName = /KEY|SECRET|TOKEN|PASSWORD|PASS/i.test(name);
    if (secretName && value.length >= 8 && content.includes(value)) {
      found.push(`the value of ${name} from .env.local`);
      continue;
    }
    if (!example.has(`${name}=${value}`) && new RegExp(`\\b${esc(name)}\\s*[:=]\\s*["'\`]?${esc(value)}`).test(content)) {
      found.push(`the line ${name}=... from .env.local`);
    }
  }
  if (/\bsk-[A-Za-z0-9_-]{20,}/.test(content)) found.push("a key that starts with sk-");
  if (/\bfc-[0-9a-f]{32}\b/i.test(content)) found.push("a Firecrawl key (fc-...)");
  for (const f of BRIGADE_FILES) {
    const code = readEnvFile(f).trim();
    if (code.length >= 6 && content.includes(code)) found.push("the brigade code from .brigade");
  }
  const assign = /(api[-_ ]?key|secret|token|password)["']?[ \t]*[:=][ \t]*["'`]?([A-Za-z0-9+/_.=-]{20,})/gi;
  let m;
  while ((m = assign.exec(content))) {
    const v = m[2];
    if (/\d/.test(v) && /[A-Za-z]/.test(v) && !/your|example|placeholder|changeme|xxxx|redacted|process\.env/i.test(v)) {
      found.push(`a literal value assigned to "${m[1]}"`);
      break;
    }
  }
  return [...new Set(found)];
}

function guardWrite(input) {
  const tool = String(input.tool_name || "");
  const target = targetPath(input.tool_input);
  if (target && path.resolve(ROOT, target).toLowerCase() === ENV_LOCAL_FILE.toLowerCase()) return; // .env.local may hold secrets
  const content = writtenStrings(input.tool_input).join("\n");
  const found = secretFindings(content);
  if (found.length) {
    const where = SHELL_TOOLS.test(tool) ? "this command" : relToRoot(target) || "this file";
    block(`Secret guard blocked ${tool}: ${where} would contain ${found.join(" and ")}. Secrets live only in .env.local (and the brigade code in .brigade). Read them in code from process.env; list names in .env.example without values.`);
  }
}

function guardRead(input) {
  const tool = String(input.tool_name || "");
  if (WRITE_TOOLS.test(tool)) return; // writing .env.local does not expose it
  const strings = allStrings(input.tool_input);
  if (SHELL_TOOLS.test(tool)) {
    const hit = strings.some((s) => isEnvLocalRef(s) && READ_VERBS.test(s));
    if (hit) block("Secret guard blocked this command: it reads .env.local or .brigade. Check variable names in .env.example instead. Keys must not reach the chat.");
    return;
  }
  if (strings.some(isEnvLocalRef)) {
    block("Secret guard blocked this call: it reads .env.local or .brigade. Check variable names in .env.example instead. Keys must not reach the chat.");
  }
}

const input = readHookInput();
if (!input) process.exit(0);
if (mode === "write") guardWrite(input);
else if (mode === "read") guardRead(input);
