import { fill } from "./copy.mjs";
import { openGroups } from "./state.mjs";

export const NOTICE_LIMIT = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

const entriesOf = (group) => Object.entries(group.rows);
const isTooOld = (group) => entriesOf(group).some(([, found]) => found.cause === "too-old");
const isUntested = (group) => entriesOf(group).length > 0 && entriesOf(group).every(([, found]) => found.cause === "untested");

function worstRow(group, rows) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const known = entriesOf(group).filter(([id]) => byId.has(id));
  const [id] = known.find(([, found]) => found.severity === "broken") ?? known[0] ?? [];
  return id === undefined ? null : byId.get(id);
}

function fit(text, copy, vars) {
  return text.length <= NOTICE_LIMIT ? text : fill(copy.notice.short, vars);
}

function changeText(group, rows, copy) {
  const vars = { tool: group.surface, version: group.observed };
  const row = worstRow(group, rows);
  const what = fill(row?.plain.what ?? copy.runtime.what, vars);
  const affects = fill(row?.plain.affects ?? copy.runtime.affects, vars);
  const options = copy.notice.options.map((option, at) => `${at + 1}. ${option}`).join("  ");
  const question = group.status === "reported" ? "" : ` ${copy.notice.ask} ${options}`;
  return fit(`${fill(copy.notice.changed, { ...vars, what, affects })}${question}`, copy, vars);
}

export function describeGroup(group, rows, copy) {
  if (isTooOld(group)) {
    const [id] = entriesOf(group).find(([, found]) => found.cause === "too-old");
    const floor = rows.find((row) => row.id === id)?.expect?.version?.min ?? "the newest version";
    return { id: group.id, offersReport: false, text: fill(copy.tooOld, { client: group.surface, floor }) };
  }
  if (isUntested(group)) return { id: group.id, offersReport: false, text: fill(copy.untested, { client: group.surface, version: group.observed }) };
  return { id: group.id, offersReport: true, text: changeText(group, rows, copy) };
}

export function noticeDue(group, now) {
  if (group.noticed_at === undefined) return true;
  return isUntested(group) && Date.parse(now) - Date.parse(group.noticed_at) >= DAY_MS;
}

export function pendingNotice(state, rows, copy, now) {
  const group = openGroups(state).find((candidate) => noticeDue(candidate, now));
  return group === undefined ? null : { group, ...describeGroup(group, rows, copy) };
}

export function markNoticed(state, id, now) {
  state.groups[id].noticed_at = now;
}
