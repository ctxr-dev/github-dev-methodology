import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { groupAlive, killGroup } from "./groups.mjs";

export const WATCH_MS = 250;
export const DEATH_CEILING_MS = 10_000;

const WATCHDOG = fileURLToPath(new URL("./watchdog.mjs", import.meta.url));
const SHELL = "/bin/sh";
const ENROL = ': > "$1/$$" && shift && exec "$@"';

let registry = null;

function registryDir() {
  if (registry !== null) return registry;
  registry = mkdtempSync(join(tmpdir(), "e2e-children-"));
  spawn(process.execPath, [WATCHDOG, String(process.pid), registry], { detached: true, stdio: "ignore" }).unref();
  return registry;
}

const enrolled = (command, args) => ["-c", ENROL, "sh", registryDir(), command, ...args];

function release(pid) {
  if (pid === undefined || groupAlive(pid)) return;
  rmSync(join(registry, String(pid)), { force: true });
}

export function runOwned(command, args, { cwd, env, input = "", timeout }) {
  const result = spawnSync(SHELL, enrolled(command, args), { cwd, env, input, encoding: "utf8", timeout, detached: true });
  if (result.error?.code === "ETIMEDOUT") killGroup(result.pid);
  release(result.pid);
  return { status: result.status, signal: result.signal, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export function runOwnedAsync(command, args, { cwd, env, input = "", timeout }) {
  return new Promise((resolve) => {
    const child = spawn(SHELL, enrolled(command, args), { cwd, env, stdio: ["pipe", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => killGroup(child.pid), timeout);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      release(child.pid);
      resolve({ status, signal, stdout, stderr });
    });
    child.stdin.end(input);
  });
}
