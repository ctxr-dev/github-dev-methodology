import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listChanges, specFiles } from "../lib/changes.mjs";
import { repoPath } from "../lib/path-prefix.mjs";
import {
  decisionLines, parseSpecText, removedBulletLine, renameLine, requirementBlocks,
} from "../lib/spec-text.mjs";

export const name = "delta-lint";

const MIN_PURPOSE_LENGTH = 50;
const DELTA_KINDS = ["added", "modified", "removed", "renamed"];
const STUB_PURPOSE = /^(?:TBD|TODO)\b|Update Purpose after archive/i;
const KEYWORD_MARKERS = ["GIVEN", "WHEN", "THEN"].map((word) => [word, new RegExp(`\\*\\*${word}\\*\\*`, "i")]);

const at = (where, index, message) => `${where}:${index + 1}: ${message}`;
const isBlank = (line) => line.trim() === "";

function preambleFindings(doc, where) {
  const index = doc.lines.slice(0, doc.preambleEnd).findIndex((line) => !isBlank(line));
  return index === -1 ? [] : [at(where, index, "text above the first ## section")];
}

function leadFindings(doc, section, leadEnd, where) {
  const allowed = section.kind === "removed" ? removedBulletLine : () => false;
  for (let i = section.start; i < leadEnd; i++) {
    if (!isBlank(doc.lines[i]) && (doc.fenced[i] || !allowed(doc.lines[i]))) {
      return [at(where, i, `text between ## ${section.title} and its first requirement`)];
    }
  }
  return [];
}

function renamedFindings(doc, section, where) {
  for (let i = section.start; i < section.end; i++) {
    if (!isBlank(doc.lines[i]) && (doc.fenced[i] || !renameLine(doc.lines[i]))) {
      return [at(where, i, `text in ## ${section.title} that is not a FROM or TO line`)];
    }
  }
  return [];
}

function missingKeywords(doc, scenario) {
  const body = [];
  for (let i = scenario.headerIndex + 1; i < scenario.end; i++) {
    if (!doc.fenced[i]) body.push(doc.lines[i]);
  }
  const text = body.join("\n");
  return KEYWORD_MARKERS.filter(([, marker]) => !marker.test(text)).map(([word]) => word);
}

function blockFindings(doc, block, where) {
  const findings = [];
  if (!decisionLines(doc, block).some((entry) => entry.ids.length > 0)) {
    findings.push(at(where, block.headerIndex, `requirement "${block.name}" has no **Decisions**: line with an ID`));
  }
  if (block.scenarios.length === 0) {
    findings.push(at(where, block.headerIndex, `requirement "${block.name}" has no scenario`));
  }
  for (const scenario of block.scenarios) {
    const missing = missingKeywords(doc, scenario);
    if (missing.length > 0) {
      findings.push(at(where, scenario.headerIndex, `scenario "${scenario.name}" lacks ${missing.join(", ")}`));
    }
  }
  return findings;
}

function sectionFindings(doc, section, where) {
  if (section.kind === "purpose") return [];
  if (!DELTA_KINDS.includes(section.kind)) {
    const message = `## ${section.title} is not an ADDED, MODIFIED, REMOVED, RENAMED or Purpose section`;
    return [at(where, section.titleIndex, message)];
  }
  if (section.kind === "renamed") return renamedFindings(doc, section, where);
  const { leadEnd, blocks } = requirementBlocks(doc, section);
  const findings = leadFindings(doc, section, leadEnd, where);
  if (section.kind === "removed") return findings;
  return [...findings, ...blocks.flatMap((block) => blockFindings(doc, block, where))];
}

function purposeTextFindings(doc, section, where) {
  const prose = doc.lines
    .slice(section.start, section.end)
    .filter((_, offset) => !doc.fenced[section.start + offset])
    .join("\n")
    .trim();
  if (STUB_PURPOSE.test(prose)) return [at(where, section.titleIndex, "## Purpose is a stub")];
  if (prose.length < MIN_PURPOSE_LENGTH) {
    return [at(where, section.titleIndex, `## Purpose is under ${MIN_PURPOSE_LENGTH} characters`)];
  }
  return [];
}

function purposeFindings(doc, where, capability, creates) {
  const purposes = doc.sections.filter((section) => section.kind === "purpose");
  if (!creates) {
    return purposes.map((section) => at(where, section.titleIndex, `## Purpose in a delta that does not create ${capability}`));
  }
  if (purposes.length === 0) return [`${where}: delta creates ${capability} and has no ## Purpose`];
  if (purposes.length > 1) return [at(where, purposes[1].titleIndex, "more than one ## Purpose")];
  return purposeTextFindings(doc, purposes[0], where);
}

function lintFile(root, { capability, file }) {
  const doc = parseSpecText(readFileSync(file, "utf8"));
  const where = repoPath(root, file);
  const creates = !existsSync(join(root, "openspec", "specs", capability, "spec.md"));
  return [
    ...preambleFindings(doc, where),
    ...doc.sections.flatMap((section) => sectionFindings(doc, section, where)),
    ...purposeFindings(doc, where, capability, creates),
  ];
}

export async function check({ root, change }) {
  const { active } = listChanges(root);
  const selected = change === undefined ? active : active.filter((entry) => entry.id === change);
  if (change !== undefined && selected.length === 0) return [`openspec/changes/${change} does not exist`];
  return selected.flatMap((entry) => specFiles(join(entry.dir, "specs")).flatMap((spec) => lintFile(root, spec)));
}
