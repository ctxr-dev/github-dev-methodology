import { readFileSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { warn } from "./lines.mjs";

const OWN_HOOK = /launcher\.sh|calmer/i;
const SCAN_LIMIT = 50_000;
const SETTINGS = Object.freeze(["settings.json", "settings.local.json"]);

export const claudeHome = ({ account, env }) => (typeof env.CLAUDE_CONFIG_DIR === "string" && isAbsolute(env.CLAUDE_CONFIG_DIR) ? env.CLAUDE_CONFIG_DIR : join(account ?? "", ".claude"));

function commandsOf(file, read) {
  try {
    const entries = JSON.parse(read(file, "utf8"))?.hooks?.PostToolUse;
    return (Array.isArray(entries) ? entries : []).flatMap((entry) => (Array.isArray(entry?.hooks) ? entry.hooks : [])).map((hook) => hook?.command).filter((command) => typeof command === "string" && !OWN_HOOK.test(command));
  } catch {
    return [];
  }
}

function pluginHookFiles(folder) {
  try {
    return readdirSync(folder, { recursive: true, withFileTypes: true }).slice(0, SCAN_LIMIT).filter((entry) => entry.isFile() && entry.name === "hooks.json").map((entry) => join(entry.parentPath, entry.name));
  } catch {
    return [];
  }
}

export function otherResultHooks(ports) {
  if (!ports.clients.has("claude") || ports.account === null) return [];
  const root = claudeHome(ports);
  const files = [...SETTINGS.map((name) => join(root, name)), ...pluginHookFiles(join(root, "plugins"))];
  return files.flatMap((file) => commandsOf(file, ports.read ?? readFileSync).map((command) => `${relative(root, file)}: ${command}`));
}

export function otherHookLines(ports) {
  const found = otherResultHooks(ports);
  if (found.length === 0) return [];
  return [warn("other-hooks", `Another PostToolUse hook runs next to Calmer's: ${found.join("; ")}. Claude keeps the last replacement that it receives, so that hook can show the model the unmasked text of a tool result.`, found)];
}
