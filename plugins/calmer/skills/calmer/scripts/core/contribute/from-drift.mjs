import { readdirSync } from "node:fs";
import { join } from "node:path";
import { readReport } from "../drift/report.mjs";
import { loadDriftState } from "../drift/store.mjs";

export const GROUP_ID = /^[a-z]+@[A-Za-z0-9._-]+$/;
const FENCED_OUTPUT = /```text\n([\s\S]*?)\n```/;
const NOTES_LINE = /^Upstream notes: (\S+)$/m;
const HEADING = /^## (\S+)$/gm;

const refused = (reason) => ({ ok: false, reason });

function findReport(home, id, read) {
  let names;
  try {
    names = readdirSync(join(home, "drift")).filter((name) => name.endsWith(".md")).sort().reverse();
  } catch {
    return null;
  }
  for (const name of names) {
    try {
      const report = readReport(join(home, "drift", name), read);
      if (report !== null && report.id === id) return report;
    } catch {
      continue;
    }
  }
  return null;
}

function sectionsOf(text) {
  const heads = [...text.matchAll(HEADING)];
  return new Map(heads.map((head, at) => [head[1], text.slice(head.index, heads[at + 1]?.index ?? text.length)]));
}

function worstRowId(group) {
  const entries = Object.entries(group.rows);
  return (entries.find(([, found]) => found.severity === "broken") ?? entries[0] ?? [])[0] ?? null;
}

function stateProblem(loaded) {
  if (loaded.status === "ok") return null;
  if (loaded.status === "missing") return "calmer: there is no drift record yet, so there is no group to contribute from";
  return "calmer: the drift record cannot be read, so run calmer doctor first";
}

export function driftSource({ home, id, rows, read }) {
  if (!GROUP_ID.test(String(id))) return refused(`calmer: "${id}" is not a drift group id, which looks like gh@2.110.0`);
  const loaded = loadDriftState(home);
  const problem = stateProblem(loaded);
  if (problem !== null) return refused(problem);
  const group = loaded.state.groups[id];
  if (group === undefined) return refused(`calmer: there is no drift group ${id}`);
  if (group.status === "resolved") return refused(`calmer: the drift group ${id} is resolved, so there is nothing to contribute`);
  const report = findReport(home, id, read);
  if (report === null) return refused(`calmer: there is no report for ${id}: run calmer drift report ${id} first`);
  const rowId = worstRowId(group);
  const row = rows.find((candidate) => candidate.id === rowId);
  const section = sectionsOf(report.text).get(rowId) ?? "";
  const changelog = NOTES_LINE.exec(section)?.[1] ?? row?.changelog ?? null;
  const command = row?.run?.join(" ") ?? rowId;
  const source = { kind: "drift", driftId: id, drift: { plain: row?.plain ?? {}, changelog }, failing: { command, output: FENCED_OUTPUT.exec(section)?.[1] ?? "" } };
  return { ok: true, source };
}
