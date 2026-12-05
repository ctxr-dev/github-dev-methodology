import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findOnPath } from "../../tests/tools/gate/client-ancestor.mjs";

export const CODEX_MINIMUM = Object.freeze([0, 156, 1]);

const VERSION_TIMEOUT_MS = 30_000;
const STEPS = Object.freeze({
  claude: "run `claude setup-token` in your own terminal and export the token it prints as CLAUDE_CODE_OAUTH_TOKEN",
  codex: "run `codex login` in your own terminal, with Codex 0.156.1 or later",
  omp: "log in to OMP in your own terminal so that its agent folder holds your login",
});
const LOGIN_FILES = Object.freeze({
  codex: { directory: (env, home) => env.CODEX_HOME ?? join(home, ".codex"), name: "auth.json", target: "codex/auth.json" },
  omp: { directory: (env, home) => env.PI_CODING_AGENT_DIR ?? join(home, ".omp", "agent"), name: "agent.db", target: "omp-agent/agent.db" },
});

const refusal = (client) => ({ ok: false, blocker: `owner step: ${STEPS[client]}` });

export function loginFor({ client, env, home = homedir() }) {
  if (client === "claude") {
    const token = env.CLAUDE_CODE_OAUTH_TOKEN;
    return typeof token === "string" && token !== "" ? { ok: true, material: { env: { CLAUDE_CODE_OAUTH_TOKEN: token }, files: {} } } : refusal(client);
  }
  const spec = LOGIN_FILES[client];
  const path = join(spec.directory(env, home), spec.name);
  return existsSync(path) ? { ok: true, material: { env: {}, files: { [spec.target]: readFileSync(path) } } } : refusal(client);
}

export function atLeast(version, minimum) {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(String(version));
  if (found === null) return false;
  const parts = found.slice(1).map(Number);
  for (let at = 0; at < minimum.length; at += 1) if (parts[at] !== minimum[at]) return parts[at] > minimum[at];
  return true;
}

export function toolFor({ client, env }) {
  const binary = findOnPath(client, env.PATH ?? "");
  if (binary === null || binary === undefined) return { ok: false, blocker: `${client} is not installed on this machine's PATH` };
  const result = spawnSync(binary, ["--version"], { encoding: "utf8", timeout: VERSION_TIMEOUT_MS });
  const version = `${result.stdout ?? ""}`.trim().split("\n")[0];
  if (client === "codex" && !atLeast(version, CODEX_MINIMUM)) return { ok: false, blocker: `codex ${version || "(version unknown)"} is older than ${CODEX_MINIMUM.join(".")}; update Codex first` };
  return { ok: true, binary, version };
}
