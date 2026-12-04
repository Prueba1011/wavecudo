// Data guard.
//   node .kiro/hooks/scripts/data-guard.mjs   (PreToolUse on file writes and shell commands)
// The files in assets/ are sourced data (terrain, weather, places, pumps, dengue, validation, seed reports)
// and stay read-only. Derived data goes to the data folder (DATA_DIR) or the build.
import { readHookInput, relToRoot, targetPath, allStrings, block } from "./lib.mjs";

const WRITE_TOOLS = /^(fs_write|fs_append|str_replace|delete_file)$/;
const SHELL_TOOLS = /^(execute_pwsh|execute_bash)$/;
// shell commands that change files there: redirects, removes, moves, writes, in-place edits (copying FROM assets is fine)
const CHANGES = /(>{1,2}\s*\S*assets[\\/])|(\b(rm|del|erase|rmdir|remove-item|ri|mv|move|move-item|mi|set-content|sc|add-content|ac|out-file|new-item|ni|sed\s+-i|truncate)\b[^;|&]*assets[\\/])/i;

const input = readHookInput();
if (!input) process.exit(0);
const tool = String(input.tool_name || "");

if (WRITE_TOOLS.test(tool)) {
  const rel = relToRoot(targetPath(input.tool_input) || "");
  if (rel && /^assets\//i.test(rel)) {
    block(`Data guard blocked ${tool} on ${rel}: files in assets/ are sourced data and stay read-only. Write derived data to the data folder (DATA_DIR) or the build, and map the Spanish field names in code.`);
  }
} else if (SHELL_TOOLS.test(tool)) {
  const cmd = allStrings(input.tool_input).join("\n");
  if (CHANGES.test(cmd)) {
    block("Data guard blocked this command: it would change files in assets/, which are sourced data and stay read-only. Write derived data to the data folder (DATA_DIR) or the build.");
  }
}
