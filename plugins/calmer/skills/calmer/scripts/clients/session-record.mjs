import { existsSync } from "node:fs";
import { collectGitConfigFiles, compareGitConfigRecord, loadGitConfigRecord, writeGitConfigRecord } from "../core/authority/git-config-record.mjs";
import { boundedExec } from "../core/exec.mjs";
import { FALLBACK_BUDGET_MS } from "./drift-session.mjs";
import { scopeBudgetMs } from "./hook-providers.mjs";
import { sharedAtomicOf } from "./probe.mjs";

function remembered(git) {
  const seen = new Map();
  return (args, where) => {
    const key = [where, ...args].join("\0");
    if (!seen.has(key)) seen.set(key, git(args, where));
    return seen.get(key);
  };
}

async function refresh({ ports, cwd }) {
  const atomic = ports.atomic ?? sharedAtomicOf();
  const bounded = boundedExec(ports.exec, scopeBudgetMs(ports) ?? FALLBACK_BUDGET_MS);
  const query = { git: remembered((args, where) => bounded.run("git", args, { cwd: where })), cwd, account: ports.account, exists: ports.exists ?? existsSync };
  const current = collectGitConfigFiles(query);
  if (current.length === 0 || bounded.wasCut()) return false;
  const record = loadGitConfigRecord({ atomic, home: ports.home });
  if (record.status === "ok" && compareGitConfigRecord(record, current).same) return false;
  await writeGitConfigRecord({ atomic, home: ports.home, ...query });
  return true;
}

export async function refreshGitConfigRecord({ ports, state, cwd }) {
  if (!state.setUp || typeof ports.home !== "string" || ports.exec === undefined) return false;
  try {
    return await refresh({ ports, cwd: cwd ?? ports.cwd ?? process.cwd() });
  } catch {
    return false;
  }
}
