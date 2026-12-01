import { entryProblems } from "../reviewers/people.mjs";
import { reviewData } from "../reviewers/settings.mjs";
import { optionIdOf, textOf } from "./answer-entry.mjs";

const NAME_SPLIT = /[\n,]/;
const LINE_SPLIT = /\n/;
const NOBODY = "nobody";
const COPILOT = "copilot";
const PEOPLE = "people";
const FILES = "files";
const YES = "yes";
const WHEN_OF_OPTION = Object.freeze({ always: "always", "if-nobody": "fallback" });
const REFUSED_AFTER = Object.freeze({ [COPILOT]: ["kind", "who"], [PEOPLE]: ["kind"] });

const isEntry = (value) => typeof value === "object" && value !== null;
const listOf = (text, splitter) => text.split(splitter).map((part) => part.trim()).filter((part) => part !== "");
const idsOf = (questions) => Object.fromEntries([...questions.values()].filter((question) => question.builds !== undefined).map((question) => [question.builds, question.id]));
const removals = (inherited, kept) => Object.fromEntries(inherited.filter((name) => !kept.has(name)).map((name) => [name, null]));

export const copilotLogin = () => reviewData().nativeBotRules.copilot_code_review;

export function reviewerChoiceOf(value) {
  const entries = Object.values(value ?? {}).filter(isEntry);
  if (entries.length === 0) return NOBODY;
  if (entries.length === 1 && entries[0].kind === "bot" && entries[0].who === copilotLogin()) return COPILOT;
  return entries.every((entry) => entry.kind === "human") ? PEOPLE : "other";
}

function recordsOf(items, ids, problems) {
  const records = [];
  let record = {};
  for (const { question, entry } of items) {
    const role = question.builds;
    const value = question.text === true ? textOf(question, entry, problems) : optionIdOf(question, entry, problems);
    if (value === undefined) continue;
    if (Object.hasOwn(record, role)) problems.push(`${question.id} is answered twice for one reviewer: end that reviewer with ${ids.more} and answer the next one after it`);
    else record[role] = value;
    if (role === "more") {
      records.push(record);
      record = {};
    }
  }
  return Object.keys(record).length === 0 ? records : [...records, record];
}

function orderProblems(record, at, ids) {
  const problems = [];
  if (at === 0 && record.choice === undefined) problems.push(`${ids.choice} comes first`);
  if (at > 0 && record.choice !== undefined) problems.push(`${ids.choice} is asked once, before the first reviewer`);
  for (const role of REFUSED_AFTER[record.choice] ?? []) if (Object.hasOwn(record, role)) problems.push(`${ids[role]} is not asked after ${ids.choice} is "${record.choice}"`);
  return problems;
}

function whoOf(record, at, ids, problems) {
  if (record.choice === COPILOT) return { kind: "bot", names: [copilotLogin()] };
  const kind = record.choice === PEOPLE ? "human" : record.kind;
  const names = record.who === undefined ? [] : listOf(record.who, NAME_SPLIT);
  if (kind === undefined) problems.push(`${ids.kind} is needed for reviewer ${at + 1}`);
  if (names.length === 0) problems.push(`${ids.who} is needed for reviewer ${at + 1}`);
  return kind === undefined || names.length === 0 ? null : { kind, names };
}

function whenOf(record, ids, problems) {
  const option = record.when ?? "always";
  if (option !== FILES) {
    if (record.paths !== undefined) problems.push(`${ids.paths} is only asked after ${ids.when} is "${FILES}"`);
    return WHEN_OF_OPTION[option];
  }
  const paths = record.paths === undefined ? [] : listOf(record.paths, LINE_SPLIT);
  if (paths.length > 0) return { paths };
  problems.push(`${ids.when}: the option ${FILES} needs the answer ${ids.paths}`);
  return null;
}

function listProblems(records, ids) {
  const problems = [];
  records.forEach((record, at) => {
    const last = at === records.length - 1;
    if (!last && record.more !== YES) problems.push(`${ids.more} is "${record.more}", which ends the list, but answers for another reviewer follow`);
    if (last && record.more === YES) problems.push(`${ids.more} is "${YES}" but no answers for the next reviewer follow`);
  });
  return problems;
}

function entriesOf(records, ids, problems) {
  const found = new Map();
  records.forEach((record, at) => {
    const order = orderProblems(record, at, ids);
    problems.push(...order);
    const who = order.length === 0 ? whoOf(record, at, ids, problems) : null;
    if (who === null) return;
    const when = whenOf(record, ids, problems);
    if (when === null) return;
    for (const name of who.names) {
      if (found.has(name)) problems.push(`reviewer "${name}" is listed twice`);
      else found.set(name, { kind: who.kind, who: name, when });
    }
  });
  for (const [name, entry] of found) problems.push(...entryProblems(name, entry));
  return found;
}

function loneWrites(record, { key, inherited, ids, inheritId }, problems) {
  for (const role of Object.keys(record).filter((name) => name !== "choice")) problems.push(`${ids[role]} is not asked after ${ids.choice} is "${record.choice}"`);
  const write = record.choice === inheritId ? { op: "unset", key } : { op: "set", key, value: removals(inherited, new Map()) };
  return { writes: [write], lookups: [] };
}

export function planReviewers({ questions, key, inherited, items, inheritId }, problems) {
  const ids = idsOf(questions);
  const records = recordsOf(items, ids, problems);
  if (records.length === 0) return { writes: [], lookups: [] };
  const first = records[0].choice;
  if (first === inheritId || first === NOBODY) return loneWrites(records[0], { key, inherited, ids, inheritId }, problems);
  problems.push(...listProblems(records, ids));
  const found = entriesOf(records, ids, problems);
  const value = { ...removals(inherited, found), ...Object.fromEntries(found) };
  return { writes: [{ op: "set", key, value }], lookups: [...found.values()].map(({ kind, who }) => ({ key, name: who, kind, who })) };
}

export function withReviewerIds(writes, lookups, ids) {
  const keys = new Set(lookups.map((lookup) => lookup.key));
  const stamp = (name, entry) => (entry === null || !ids.has(name) ? entry : { kind: entry.kind, who: entry.who, id: ids.get(name), when: entry.when });
  return writes.map((write) => (write.op === "set" && keys.has(write.key) ? { ...write, value: Object.fromEntries(Object.entries(write.value).map(([name, entry]) => [name, stamp(name, entry)])) } : write));
}
