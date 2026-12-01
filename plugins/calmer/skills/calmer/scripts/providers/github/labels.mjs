import { fail, finding, warn } from "../../core/acceptance/finding.mjs";

export const DESCRIPTION_MAX = 100;
export const AREA_MAX = 15;
const ARCHIVE_COLOR = "CFD3D7";
const ARCHIVE_NOTE = "Archived: a native field replaced this label";

export const LOCKED = Object.freeze([
  ["needs-triage", "FBCA04", "New issue; nobody has triaged it yet. Removed at first triage."],
  ["needs-info", "FBCA04", "Waiting for the reporter. Closed after 7 days without a reply."],
  ["needs-human", "FBCA04", "Agent is blocked or unsure. A human decides; remove the label to re-queue."],
  ["agent:authored", "5319E7", "Written mainly by an AI agent. Added at creation; never removed."],
  ["agent:assisted", "5319E7", "Human-led work with AI assistance. Added at creation; never removed."],
  ["agent:working", "5319E7", "An agent holds the claim. Removed when the PR is ready or the claim is released."],
  ["breaking-change", "B60205", "Breaks backward compatibility; needs a major bump and a release-note callout."],
  ["do-not-merge", "E11D21", "Human veto: calmer refuses to merge while this label is present."],
  ["stale", "CFD3D7", "No activity in the stale window. Closed by the bot unless updated."],
  ["never-stale", "CFD3D7", "Exempt from stale handling. Comment why."],
  ["dependencies", "0366D6", "Pull requests that update a dependency file"],
].map(([name, color, description]) => Object.freeze({ name, color, description })));

const ALWAYS_REPLACED = [/^priority[:/]/i, /^p[0-3]$/i, /^severity[:/]/i, /^size\//i, /^effort[:/]/i, /^status[:/]/i, /^workflow::/i, /^(blocked|in progress|epic)$/i, /^parent:/i, /^(phase|release):/i, /^scope:(breaking|additive)$/i];
const TYPE_REPLACED = [/^type:/i, /^kind\//i, /^(bug|enhancement)$/i];

const replaced = (name, hasIssueTypes) => [...ALWAYS_REPLACED, ...(hasIssueTypes ? TYPE_REPLACED : [])].some((pattern) => pattern.test(name));
export const archivedName = (name) => `archived:${name}`.slice(0, 50);

export function checkLabels({ labels, hasIssueTypes }) {
  const findings = [];
  const fixes = [];
  const present = new Set(labels.map((label) => label.name.toLowerCase()));
  for (const locked of LOCKED) {
    if (present.has(locked.name)) continue;
    findings.push(fail("LB001", `the locked label ${locked.name} is missing`, "run calmer validate labels --fix to create it"));
    fixes.push({ op: "create", label: { name: locked.name, color: locked.color, description: locked.description } });
  }
  for (const label of labels) {
    if (label.description.trim() === "") findings.push(fail("LB002", `the label ${label.name} has no description`, `add a plain-language description of at most ${DESCRIPTION_MAX} characters`));
    else if (label.description.length > DESCRIPTION_MAX) findings.push(fail("LB003", `the description of ${label.name} is ${label.description.length} characters`, `shorten it to ${DESCRIPTION_MAX} characters or fewer`));
    if (replaced(label.name, hasIssueTypes)) {
      findings.push(warn("LB004", `the label ${label.name} is replaced by a native field`, "run calmer validate labels --fix to archive it; no issue is rewritten"));
      fixes.push({ op: "archive", name: label.name, archived: { new_name: archivedName(label.name), color: ARCHIVE_COLOR, description: ARCHIVE_NOTE } });
    }
  }
  const areas = labels.filter((label) => label.name.startsWith("area:")).length;
  if (areas > AREA_MAX) findings.push(warn("LB005", `${areas} area labels exist; at most ${AREA_MAX} keep the set readable`, "merge area labels that overlap"));
  return { findings, fixes };
}

export async function applyFixes(store, fixes) {
  const done = [];
  const failed = [];
  for (const fix of fixes) {
    try {
      if (fix.op === "create") await store.createLabel(fix.label);
      else await store.archiveLabel(fix.name, fix.archived);
      done.push(fix.op === "create" ? `created ${fix.label.name}` : `archived ${fix.name}`);
    } catch (error) {
      failed.push(`${fix.op} ${fix.op === "create" ? fix.label.name : fix.name} failed: ${String(error.message).split("\n")[0].slice(0, 120)}`);
    }
  }
  return { done, failed };
}

export const labelSummary = (labels) => finding("LB000", "ok", `${labels.length} labels`, "");
