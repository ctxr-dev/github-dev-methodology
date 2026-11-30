import { spawnSync } from "node:child_process";
import { accessSync, constants, realpathSync } from "node:fs";
import { basename, delimiter, join } from "node:path";

export const CLIENT_NAMES = ["claude", "codex", "omp"];
export const PS_CANDIDATES = ["/bin/ps", "/usr/bin/ps"];
export const UNKNOWN_CLIENT = "unknown";

const MAX_DEPTH = 64;

export function isExecutable(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function findOnPath(name, pathVariable = "") {
  const dir = pathVariable.split(delimiter).find((entry) => entry !== "" && isExecutable(join(entry, name)));
  return dir === undefined ? null : realpathSync(join(dir, name));
}

export function firstRecordPs(candidates = PS_CANDIDATES) {
  const found = candidates.find(isExecutable);
  return found === undefined ? null : realpathSync(found);
}

function runPs(ps, pid) {
  return spawnSync(ps, ["-o", "ppid=,comm=", "-p", String(pid)], { encoding: "utf8" });
}

function parseRow(output) {
  const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(output.split("\n")[0] ?? "");
  return match ? { ppid: Number(match[1]), command: basename(match[2]) } : null;
}

export function clientAncestor({ ps, from = process.pid, run = runPs }) {
  let pid = from;
  for (let depth = 0; depth < MAX_DEPTH && pid > 1; depth += 1) {
    const result = run(ps, pid);
    const row = result.status === 0 ? parseRow(String(result.stdout)) : null;
    if (row === null) return UNKNOWN_CLIENT;
    if (CLIENT_NAMES.includes(row.command)) return row.command;
    pid = row.ppid;
  }
  return null;
}
