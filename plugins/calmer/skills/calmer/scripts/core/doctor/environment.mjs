import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_GUARD, launchEnvironmentLines } from "../context/session.mjs";
import { codexRulesLines, rulesPath } from "../init/codex-rules.mjs";
import { tokenClassLine, tokenClassOf } from "../init/token-line.mjs";
import { codexCanaryGreen } from "./canary.mjs";
import { GITHUB_TOKEN_HOST, ok, warn } from "./lines.mjs";

const PREFIX_LENGTH = 12;
const PREFIXES = new WeakMap();

export function guardOf(ports) {
  try {
    const names = JSON.parse(ports.read(join(ports.assetsDir, "guard", "hook-switches.json"), "utf8")).hookManagers.map((entry) => entry.name);
    return { ...DEFAULT_GUARD, hookSwitches: [...new Set([...DEFAULT_GUARD.hookSwitches, ...names])] };
  } catch {
    return DEFAULT_GUARD;
  }
}

export function launchLines(ports) {
  return launchEnvironmentLines({ env: ports.env, account: ports.account ?? "", guard: guardOf(ports) }).map((message) => warn(`launch-environment.${message.split(" ")[0]}`, message));
}

function readTokenPrefix(ports) {
  try {
    const result = ports.exec.run("gh", ["auth", "token"], { cwd: ports.cwd, timeout: 60_000, env: GITHUB_TOKEN_HOST });
    return result.status === 0 ? String(result.stdout).trim().slice(0, PREFIX_LENGTH) : "";
  } catch {
    return "";
  }
}

export function tokenPrefixOf(ports) {
  if (!PREFIXES.has(ports)) PREFIXES.set(ports, readTokenPrefix(ports));
  return PREFIXES.get(ports);
}

export function tokenLines(ports) {
  const prefix = tokenPrefixOf(ports);
  return [(tokenClassOf(prefix) === "classic" ? warn : ok)("token", tokenClassLine(prefix))];
}

export function codexLines(ports) {
  if (!ports.clients.has("codex") || ports.account === null) return [];
  const path = rulesPath({ account: ports.account, env: ports.env });
  const present = existsSync(path);
  return codexRulesLines({ present, text: present ? readFileSync(path, "utf8") : "", scriptPath: ports.scriptPath, canaryGreen: codexCanaryGreen(ports) });
}

export const environmentLines = (ports) => [...launchLines(ports), ...tokenLines(ports), ...codexLines(ports)];
