import { mapSignal } from "./table.mjs";

export const RED_RESULTS = Object.freeze(["failure", "cancelled", "timed_out", "needs_action"]);
const OTHER_RANK = Object.freeze({ unavailable: 2, pending: 3, green: 4 });

function signalOf(row, windowClosed) {
  if (row.state === "missing") return ["check.missing", { window: windowClosed ? "closed" : "open" }];
  if (row.state === "queued" || row.state === "running") return ["check." + row.state, {}];
  return ["check." + (row.result ?? "unreadable"), {}];
}

function rollupSignal(ci) {
  if (ci?.state === "queued" || ci?.state === "running") return ["check." + ci.state, {}];
  return ["check." + (ci?.result ?? "success"), {}];
}

function rankOf(mapped) {
  if (mapped.state === "red_blocking") return mapped.reason === "ci_red" ? 0 : 1;
  return OTHER_RANK[mapped.state] ?? 4;
}

const isRed = (row) => row.state === "completed" && RED_RESULTS.includes(row.result);

const record = (reviewer, blocking, found) => ({ reviewer, kind: "check", domain: "ci", blocking, answered: false, requestedAt: null, person: null, ...found });

export function ciOutcomes(snapshot, { now, windowMs }) {
  const rows = snapshot.checks ?? [];
  const closed = now - Date.parse(snapshot.headPushedAt) >= windowMs;
  const required = rows.filter((row) => row.required);
  let signals = [];
  if (required.length > 0) signals = required.map((row) => signalOf(row, closed));
  else if (rows.length === 0) signals = [rollupSignal(snapshot.ci)];
  const mapped = signals.map(([name, facts]) => mapSignal(name, facts));
  const worst = mapped.length === 0 ? { state: "green", reason: null } : mapped.reduce((best, item) => (rankOf(item) < rankOf(best) ? item : best));
  const optional = rows.filter((row) => !row.required && isRed(row)).map((row) => record(row.name, false, { state: "red_advisory", reason: null }));
  return [record("ci", true, worst), ...optional];
}
