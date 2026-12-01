import { RANK, worstLevel } from "./lines.mjs";

const WORDS = Object.freeze({ warn: "yellow", fail: "red" });
const TABLE_HEAD = Object.freeze(["| level | check | what to know |", "| --- | --- | --- |"]);

const cell = (text) => String(text).replace(/\s*\n\s*/g, " ").replaceAll("|", "\\|");
const row = (entry) => `| ${WORDS[entry.level]} | ${cell(entry.id)} | ${cell(entry.message)} |`;

export function humanLines(lines, { all = false } = {}) {
  const out = [];
  for (const entry of lines.filter((candidate) => candidate.level === "ok")) {
    out.push(...entry.message.split("\n"));
    if (all) out.push(...(entry.details ?? []).map((text) => `  ${text}`));
  }
  const problems = lines.filter((candidate) => candidate.level !== "ok").sort((a, b) => RANK[b.level] - RANK[a.level]);
  if (problems.length === 0) return out;
  const detailRows = all ? problems.flatMap((entry) => (entry.details ?? []).map((text) => `  ${entry.id}: ${text}`)) : [];
  return [...out, "", `Needs attention (${problems.length}):`, ...TABLE_HEAD, ...problems.map(row), ...detailRows];
}

export const doctorData = (lines) => ({ checks: lines.map(({ id, level, message, details }) => ({ id, level, message, ...(details === undefined ? {} : { details }) })) });

export const doctorExit = (lines) => (worstLevel(lines) === "fail" ? 1 : 0);

export const asEntries = (lines, level) => lines.filter((entry) => entry.level === level).map(({ id, message }) => ({ id, message }));
