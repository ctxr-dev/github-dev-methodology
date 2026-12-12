import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { SCRIPTS_DIR } from "../../seams/lib/tmp.mjs";

const HOOK_PROCESS = join(SCRIPTS_DIR, "clients", "hook-process.mjs");
const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
export const HANG_GUARD_MS = 60_000;

const accountPreload = (account) => ['import os from "node:os";', 'import { syncBuiltinESMExports } from "node:module";', `os.userInfo = () => ({ homedir: ${JSON.stringify(account)} });`, "syncBuiltinESMExports();", ""].join("\n");

export function spawnedWorld(t, world) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "spawned-hook-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const account = join(root, "account");
  mkdirSync(account);
  writeFileSync(join(account, ".calmer.configured"), `${world.env.home}\n`);
  const preload = join(root, "account-lookup.mjs");
  writeFileSync(preload, accountPreload(account));
  return { preload, cwd: world.worktree };
}

export function spawnedAnswer(spawned, client, command) {
  const payload = JSON.stringify({ session_id: "sess-1", cwd: spawned.cwd, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" });
  const args = ["--import", pathToFileURL(spawned.preload).href, HOOK_PROCESS, "--client", client, "--event", "pre"];
  const started = performance.now();
  const result = spawnSync(process.execPath, args, { input: payload, encoding: "utf8", env: { PATH: process.env.PATH }, timeout: HANG_GUARD_MS, maxBuffer: 1 << 26 });
  const ms = performance.now() - started;
  const line = String(result.stdout ?? "").split("\n")[0];
  const answer = line.startsWith("{") ? JSON.parse(line) : { d: "none", r: `${result.error?.code ?? result.signal ?? result.status} ${String(result.stderr ?? "").slice(0, 200)}` };
  return { answer, ms };
}
