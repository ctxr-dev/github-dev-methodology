import { escapeRefused } from "../text-classes.mjs";
import { renderReason } from "../outcomes/copy.mjs";
import { waitOf } from "../watch/wait.mjs";
import { STATUS_COPY } from "./copy.mjs";
import { GROUP_TITLES, GROUPS } from "./groups.mjs";

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
const clock = (iso) => (iso === null ? "an unknown time" : `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`);

function sentenceOf(row, detail) {
  if (row.group === "foreign") return [row.branch === null ? null : fill(STATUS_COPY.foreignBranch, { branch: row.branch }), STATUS_COPY.foreignFolder].filter(Boolean).join(" ");
  if (row.reason !== null) {
    const who = detail.who.map((person) => person.login).join(", ");
    return renderReason(row.reason, { who: who === "" ? STATUS_COPY.unknownReviewer : who, time: clock(row.since), position: detail.position ?? "unknown" }) ?? "";
  }
  return row.pr === null ? STATUS_COPY.agentWorking : STATUS_COPY.pullRequestUnread;
}

function waitSuffix(row, detail, now) {
  if (row.since === null || detail.who.length === 0) return "";
  const waited = waitOf({ since: row.since, now, who: detail.who });
  return ` (${waited.highlight ? "long wait: " : ""}${waited.text})`;
}

const askedOf = (row, detail) => (row.state === "waiting" ? detail : { ...detail, who: [] });

function rowLine(row, detail, now) {
  const asked = askedOf(row, detail);
  const subject = row.group === "foreign" ? row.path : (row.key ?? row.branch ?? row.path);
  const pull = row.pr === null ? "" : `, ${fill(STATUS_COPY.pullRequest, { number: row.pr })}`;
  return escapeRefused(`  ${subject}${pull}: ${sentenceOf(row, asked)}${waitSuffix(row, asked, now)}`);
}

export function statusLines({ repo, data, details, now }) {
  if (GROUPS.every((group) => data[group].length === 0)) return [escapeRefused(`${repo}: ${STATUS_COPY.quiet}`)];
  const lines = [escapeRefused(repo)];
  for (const group of GROUPS.filter((name) => data[name].length > 0)) {
    lines.push(GROUP_TITLES[group], `   ${STATUS_COPY.hints[group]}`);
    for (const row of data[group]) lines.push(rowLine(row, details.get(row) ?? { who: [], position: null }, now));
  }
  return lines;
}
