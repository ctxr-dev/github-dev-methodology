import { runData } from "./data-probe.mjs";
import { runExec } from "./exec-probe.mjs";
import { applyResults, emptyState } from "./state.mjs";

const RANK = Object.freeze({ session: 0, doctor: 1 });
const RUNNABLE = new Set(["exec", "rest", "schema", "data"]);
const NO_PROBE = "GitHub is not checked in this project";

export const tableOf = (fileRows, probes = []) => [...fileRows, ...probes.map((probe) => probe.row)];

export function selectRows(rows, { tier, only }) {
  return rows.filter((row) => RUNNABLE.has(row.kind) && RANK[row.tier] !== undefined && RANK[row.tier] <= RANK[tier] && (only === undefined || only.includes(row.id)));
}

async function runProbe(row, probes, vars) {
  const probe = probes.find((candidate) => candidate.row.id === row.id);
  if (probe === undefined) return { status: "unknown", detail: NO_PROBE };
  try {
    return await probe.run(vars);
  } catch {
    return { status: "unknown", detail: "the check could not run" };
  }
}

function runRow(row, deps) {
  if (row.kind === "exec") return runExec(row, { vars: deps.vars, exec: deps.exec, cache: deps.cache });
  if (row.kind === "data") return runData(row, { dataDir: deps.dataDir, now: deps.now });
  return runProbe(row, deps.probes ?? [], deps.vars ?? {});
}

export async function runChecks(deps) {
  const shared = { ...deps, vars: deps.vars ?? {}, cache: deps.cache ?? new Map() };
  const chosen = selectRows(deps.rows, deps);
  return Promise.all(chosen.map(async (row) => ({ row, ...(await runRow(row, shared)) })));
}

const isTargeted = (row, changed) => row.kind === "exec" && row.tier === "doctor" && row.slow !== true && changed.has(row.surface);

export async function runSessionCheck({ rows, probes = [], loaded, vars = {}, exec, now, dataDir }) {
  const state = loaded.status === "ok" ? loaded.state : emptyState();
  const cache = new Map();
  const daily = await runChecks({ rows, probes, vars, exec, tier: "session", now, dataDir, cache });
  const changed = new Set(daily.filter((result) => result.version !== undefined && result.version !== state.versions[result.row.surface]).map((result) => result.row.surface));
  for (const group of Object.values(state.groups)) if (group.status !== "resolved") changed.add(group.surface);
  const targeted = rows.filter((row) => isTargeted(row, changed));
  const details = await runChecks({ rows: targeted, probes, vars, exec, tier: "doctor", now, dataDir, cache });
  const results = [...daily, ...details];
  state.session_checked_at = now;
  return { results, events: applyResults(state, results, now), state };
}

export async function runDoctorCheck({ rows, probes = [], loaded, vars = {}, exec, now, dataDir, only }) {
  const state = loaded.status === "ok" ? loaded.state : emptyState();
  const results = await runChecks({ rows, probes, vars, exec, tier: "doctor", now, dataDir, only });
  state.session_checked_at = now;
  return { results, events: applyResults(state, results, now), state };
}
