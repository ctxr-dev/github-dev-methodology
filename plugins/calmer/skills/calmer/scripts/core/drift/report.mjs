import { readFileSync } from "node:fs";
import { join } from "node:path";
import { safeSegment } from "../paths.mjs";
import { fill } from "./copy.mjs";
import { LINE_LIMIT, cutLines, redactText } from "./redact.mjs";

export const REPORT_KIND = "drift-report";
const GROUP_LINE = /^Group: (\S+)$/m;

export const reportPath = (home, surface, now) => join(home, "drift", `${String(now).slice(0, 10)}-${safeSegment(surface)}.md`);

function rowSection(id, found, row, who, copy) {
  const output = cutLines(redactText(found.output ?? "", who), LINE_LIMIT);
  const lines = [`## ${id}`, "", `Status: ${found.severity} (${found.cause})`, `Detail: ${redactText(found.detail, who)}`];
  if (row !== undefined) lines.push(`Upstream notes: ${row.changelog}`, `Likely files: ${row.files.join(", ")}`);
  if (output.text !== "") lines.push("", `${copy.report.label} ${output.cut ? fill(copy.report.cut, { limit: LINE_LIMIT }) : ""}`.trim(), "", "```text", output.text, "```");
  return lines.join("\n");
}

export function buildReport({ group, rows, copy, now, who = {} }) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const head = [
    `# ${fill(copy.report.title, { tool: group.surface, version: group.observed })}`,
    "",
    `Date: ${String(now).slice(0, 10)}`,
    `Group: ${group.id}`,
    `Last version that passed: ${group.last_ok ?? "unknown"}`,
    "",
  ];
  const sections = Object.entries(group.rows).map(([id, found]) => rowSection(id, found, byId.get(id), who, copy));
  return `${[...head, ...sections].join("\n")}\n`;
}

export async function writeReport({ atomic, home, group, rows, copy, now, who }) {
  const path = reportPath(home, group.surface, now);
  await atomic.writeKind(REPORT_KIND, path, buildReport({ group, rows, copy, now, who }));
  return { path };
}

export function readReport(path, read = readFileSync) {
  const text = String(read(path, "utf8"));
  const id = GROUP_LINE.exec(text)?.[1] ?? null;
  return id === null ? null : { id, text };
}
