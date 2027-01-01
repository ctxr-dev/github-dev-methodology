import { readFileSync } from "node:fs";

export const STATE_VERSION = 2;
export const MAX_GROUPS = 50;
export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;
const DETAIL_LIMIT = 500;
const OUTPUT_LIMIT = 4000;
const STATUSES = new Set(["open", "reported", "dismissed", "resolved"]);
const SEVERITIES = new Set(["broken", "warn"]);
const SEVERITY_RANK = { broken: 0, warn: 1 };
const UNVERSIONED = { rest: "api", schema: "api", data: "data" };

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const clip = (text, limit) => (typeof text === "string" ? text.slice(0, limit) : null);

export const emptyState = () => ({ v: STATE_VERSION, versions: {}, last_ok: {}, groups: {}, session_checked_at: null });

const rowIsValid = (found) => isObject(found) && SEVERITIES.has(found.severity);
const groupIsValid = (group) => isObject(group) && STATUSES.has(group.status) && isObject(group.rows) && Object.values(group.rows).every(rowIsValid);

function isValidState(value) {
  return isObject(value) && value.v === STATE_VERSION && isObject(value.versions) && isObject(value.last_ok) && isObject(value.groups)
    && (value.session_checked_at === null || typeof value.session_checked_at === "string") && Object.values(value.groups).every(groupIsValid);
}

export function readState(path, { read = readFileSync } = {}) {
  let text;
  try {
    text = read(path, "utf8");
  } catch (error) {
    return error?.code === "ENOENT" ? { status: "missing" } : { status: "unreadable", error: error?.code ?? "unreadable" };
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { status: "corrupt" };
  }
  if (isObject(value) && Number.isInteger(value.v) && value.v > STATE_VERSION) return { status: "newer", version: value.v };
  return isValidState(value) ? { status: "ok", state: value } : { status: "corrupt" };
}

function clearRow(state, result, now) {
  state.last_ok[result.row.id] = { at: now, version: state.versions[result.row.surface] ?? null };
  for (const group of Object.values(state.groups)) {
    if (group.status === "resolved" || !(result.row.id in group.rows)) continue;
    delete group.rows[result.row.id];
    if (Object.keys(group.rows).length === 0) Object.assign(group, { status: "resolved", resolved_at: now });
  }
}

const observedOf = (state, found) => state.versions[found.surface] ?? UNVERSIONED[found.kind] ?? "unknown";

function createGroup(state, result, observed, now) {
  return { surface: result.row.surface, observed, last_ok: state.last_ok[result.row.id]?.version ?? null, status: "open", first_seen: now, last_seen: now, seen: 0, rows: {}, report_path: null };
}

function recordFinding(state, result, now) {
  const observed = observedOf(state, result.row);
  const id = `${result.row.surface}@${observed}`;
  const created = state.groups[id] === undefined;
  const group = state.groups[id] ?? (state.groups[id] = createGroup(state, result, observed, now));
  const reopened = group.status === "resolved";
  if (reopened) {
    Object.assign(group, { status: "open", resolved_at: null });
    delete group.noticed_at;
    delete group.dismissed_at;
  }
  group.rows[result.row.id] = { severity: result.status === "broken" ? "broken" : "warn", cause: result.cause ?? "changed", detail: clip(result.detail, DETAIL_LIMIT) ?? "", output: clip(result.output, OUTPUT_LIMIT) };
  Object.assign(group, { last_seen: now, seen: group.seen + 1 });
  if (created) return [{ type: "new", id }];
  return reopened ? [{ type: "reopened", id }] : [];
}

function trimGroups(state) {
  const ids = Object.keys(state.groups);
  const dropped = ids.filter((id) => state.groups[id].status === "resolved").sort((a, b) => Date.parse(state.groups[a].last_seen) - Date.parse(state.groups[b].last_seen));
  for (const id of dropped.slice(0, Math.max(0, ids.length - MAX_GROUPS))) delete state.groups[id];
}

export function applyResults(state, results, now) {
  for (const result of results) if (typeof result.version === "string") state.versions[result.row.surface] = result.version;
  const events = [];
  for (const result of results) {
    if (result.status === "ok") clearRow(state, result, now);
    else if (result.status === "broken" || result.status === "warn") events.push(...recordFinding(state, result, now));
  }
  trimGroups(state);
  return events;
}

export const worstSeverity = (group) => Object.values(group.rows).reduce((worst, found) => (SEVERITY_RANK[found.severity] < SEVERITY_RANK[worst] ? found.severity : worst), "warn");

const withId = ([id, group]) => ({ id, ...group });

export function openGroups(state) {
  return Object.entries(state.groups).filter(([, group]) => group.status === "open").map(withId).sort((a, b) => SEVERITY_RANK[worstSeverity(a)] - SEVERITY_RANK[worstSeverity(b)]);
}

export const attentionGroups = (state) => Object.entries(state.groups).filter(([, group]) => group.status === "open" || group.status === "reported").map(withId);

export function markProposed(state, ids, now) {
  for (const id of ids) state.groups[id].proposed_at = now;
}

export function setStatus(state, id, status, now) {
  const group = state.groups[id];
  return group === undefined ? null : Object.assign(group, { status, [`${status}_at`]: now });
}
