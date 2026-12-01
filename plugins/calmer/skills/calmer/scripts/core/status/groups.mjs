export const GROUPS = Object.freeze(["needs_you", "waiting", "holds_lease", "done", "foreign"]);

export const GROUP_TITLES = Object.freeze({
  needs_you: "Needs you",
  waiting: "Waiting on CI or review",
  holds_lease: "Agent holds the lease",
  done: "Done and prune candidates",
  foreign: "Foreign worktrees",
});

const STATE_GROUP = Object.freeze({ you: "needs_you", ready: "holds_lease", agent: "holds_lease", waiting: "waiting", done: "done" });

export function groupOf({ state, needs_you: needsYou }) {
  if (needsYou === true) return "needs_you";
  return STATE_GROUP[state] ?? "holds_lease";
}

const sinceMs = (row) => (row.since === null ? Infinity : Date.parse(row.since));
const text = (value) => String(value ?? "");

export const orderRows = (rows) => [...rows].sort((a, b) => sinceMs(a) - sinceMs(b) || text(a.key).localeCompare(text(b.key)) || text(a.path).localeCompare(text(b.path)));

export function groupRows(rows) {
  return Object.fromEntries(GROUPS.map((group) => [group, orderRows(rows.filter((row) => row.group === group))]));
}
