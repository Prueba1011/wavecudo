// Credit guard.
//   node .kiro/hooks/scripts/credit-guard.mjs   (PreToolUse on shell commands)
// Firecrawl credits are limited (FIRECRAWL_MONTHLY_CAP a month). During development the news search runs against
// a stub; a live call is allowed only when the command carries FIRECRAWL_LIVE_TEST=1, after asking the user.
import { readHookInput, allStrings, block } from "./lib.mjs";

const SHELL_TOOLS = /^(execute_pwsh|execute_bash)$/;
const LIVE = /api\.firecrawl\.dev|firecrawl\.dev\/v\d/i;
const SEARCH_RUN = /\bnpm\s+run\s+(news|search)[\w:-]*\b|\/api\/news\/search\b/i;

const input = readHookInput();
if (!input) process.exit(0);
if (!SHELL_TOOLS.test(String(input.tool_name || ""))) process.exit(0);
const cmd = allStrings(input.tool_input).join("\n");
if ((LIVE.test(cmd) || SEARCH_RUN.test(cmd)) && !/FIRECRAWL_LIVE_TEST=1/.test(cmd)) {
  block("Credit guard blocked this command: it would call Firecrawl and spend credits. Use the stubbed Firecrawl in tests. For the one live test of the news search, ask the user first, then add FIRECRAWL_LIVE_TEST=1 to the command.");
}
