import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, "..", "..", "..");
export const PLUGIN_SOURCE = join(REPO, "plugins", "calmer");
export const SHELLS = ["dash", "bash", "sh"].filter((name) => spawnSync("sh", ["-c", `command -v ${name}`]).status === 0);

export function copyProduct() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "launcher-product-")));
  const plugin = join(root, "calmer");
  cpSync(PLUGIN_SOURCE, plugin, { recursive: true });
  return { root, plugin, drop: () => rmSync(root, { recursive: true, force: true }) };
}

export function pointAtAccount(plugin, account) {
  const launcher = join(plugin, "skills", "calmer", "scripts", "clients", "launcher.sh");
  const text = readFileSync(launcher, "utf8");
  const patched = text.replace('eval "account=~$user"', `account=${account}`);
  if (patched === text) throw new Error("the account lookup line is gone from launcher.sh");
  writeFileSync(launcher, patched);
  const paths = join(plugin, "skills", "calmer", "scripts", "core", "paths.mjs");
  const source = readFileSync(paths, "utf8");
  const moved = source.replace("return userInfo().homedir;", `return ${JSON.stringify(account)};`);
  if (moved === source) throw new Error("accountFolder changed shape");
  writeFileSync(paths, moved);
  return launcher;
}

export function makeAccount(root, { configured = true, record = process.execPath } = {}) {
  const account = join(root, `account-${Math.random().toString(36).slice(2, 8)}`);
  const home = join(account, ".calmer");
  mkdirSync(join(home, "state"), { recursive: true });
  if (configured) writeFileSync(join(account, ".calmer.configured"), `${home}\n`);
  if (record !== null) writeFileSync(join(home, "state", "node-path"), `${record}\n`);
  return { account, home, state: join(home, "state") };
}

export function stubNode(dir, body) {
  const path = join(dir, `stub-node-${Math.random().toString(36).slice(2, 8)}`);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

export const HANG_GUARD_MS = 120000;

export function runLauncher({ launcher, shell = "sh", args = ["--client", "claude"], input = "", env = {}, timeout = HANG_GUARD_MS }) {
  const result = spawnSync(shell, [launcher, ...args], { input, encoding: "utf8", timeout, env: { PATH: process.env.PATH, ...env } });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, signal: result.signal };
}

const WATCHDOG_LINE = /^( *)sleep (\d+) &$/m;

export const watchdogSecondsOf = (text) => Number(WATCHDOG_LINE.exec(text)?.[2]);

export function shortenWatchdog(launcher, seconds) {
  const text = readFileSync(launcher, "utf8");
  const patched = text.replace(WATCHDOG_LINE, `$1sleep ${seconds} &`);
  if (patched === text) throw new Error("the watchdog line is gone from launcher.sh");
  writeFileSync(launcher, patched);
}

export const stamp = (state, name) => (existsSync(join(state, name)) ? readFileSync(join(state, name), "utf8").trim() : null);
