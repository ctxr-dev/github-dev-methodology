import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ASSETS_DIR } from "../core/config/context.mjs";
import { sessionCheckDue } from "../core/drift/cap.mjs";
import { loadRows } from "../core/drift/contracts.mjs";
import { loadCopy } from "../core/drift/copy.mjs";
import { markNoticed, pendingNotice } from "../core/drift/notice.mjs";
import { loadDriftState, saveDriftState } from "../core/drift/store.mjs";
import { runSessionCheck, tableOf } from "../core/drift/tiers.mjs";
import { driftMembersOf, scopeBudgetMs } from "./hook-providers.mjs";
import { sharedAtomicOf } from "./probe.mjs";

export const FALLBACK_BUDGET_MS = 20000;
export const CHECK_FAILED = "Calmer could not check the tools it relies on this time. Run: calmer doctor";
export const answerLine = (id) => `If the user answers yes, run: calmer drift report ${id}. If the user answers no, do not ask again, run: calmer drift dismiss ${id}.`;

const CUT = Symbol("cut");
const usable = (loaded) => loaded.status === "ok" || loaded.status === "missing";

export function boundedExec(exec, budgetMs, clock = Date.now) {
  const endsAt = clock() + budgetMs;
  let cut = false;
  const run = (tool, args, options = {}) => {
    const left = endsAt - clock();
    if (left <= 0) {
      cut = true;
      return { status: null, signal: "SIGTERM", stdout: "", stderr: "", error: { code: "ETIMEDOUT" } };
    }
    return exec.run(tool, args, { ...options, timeout: Math.min(options.timeout ?? left, left) });
  };
  return { run, wasCut: () => cut, left: () => Math.max(0, endsAt - clock()) };
}

async function within(work, ms) {
  const controller = new AbortController();
  const clock = sleep(ms, CUT, { signal: controller.signal }).catch(() => CUT);
  try {
    return await Promise.race([work, clock]);
  } finally {
    controller.abort();
  }
}

async function checkedState({ loaded, table, members, ports, bounded, now, assetsDir }) {
  if (!sessionCheckDue(loaded, now)) return { state: loaded.state, ran: false };
  const vars = { plugin_root: join(dirname(assetsDir), "..", ".."), cwd: ports.cwd };
  const work = runSessionCheck({ rows: table, probes: members.probes, loaded, vars, exec: bounded, now, dataDir: join(assetsDir, "data", "secrets") });
  const done = await within(work, bounded.left());
  if (done === CUT || bounded.wasCut()) return { state: null, ran: false };
  return { state: done.state, ran: true };
}

function savedState(home) {
  const again = loadDriftState(home);
  return again.status === "ok" ? again.state : null;
}

export async function driftNotice({ ports, state, env }) {
  const loaded = loadDriftState(ports.home);
  if (!usable(loaded)) return [];
  const now = new Date(ports.now()).toISOString();
  const assetsDir = ports.assetsDir ?? ASSETS_DIR;
  const bounded = boundedExec(ports.exec, scopeBudgetMs(ports) ?? FALLBACK_BUDGET_MS);
  const members = await driftMembersOf({ ports, state, env, exec: bounded });
  const table = tableOf(ports.driftRows ?? loadRows(join(assetsDir, "contracts")), members.probes);
  const checked = await checkedState({ loaded, table, members, ports, bounded, now, assetsDir });
  const current = checked.state ?? savedState(ports.home);
  if (current === null) return [];
  const pending = pendingNotice(current, table, loadCopy(join(assetsDir, "drift-copy")), now);
  if (pending !== null) markNoticed(current, pending.group.id, now);
  if (checked.ran || pending !== null) await saveDriftState({ atomic: ports.atomic ?? sharedAtomicOf(), home: ports.home, loaded, state: current });
  return pending === null ? [] : [pending.text, ...(pending.offersReport ? [answerLine(pending.group.id)] : [])];
}

export async function driftLines({ ports, state, env }) {
  if (!state.setUp || typeof ports.home !== "string" || ports.exec === undefined) return [];
  try {
    return await driftNotice({ ports, state, env });
  } catch {
    return [CHECK_FAILED];
  }
}
