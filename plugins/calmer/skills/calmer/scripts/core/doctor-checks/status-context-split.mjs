import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { sizeRuleLines } from "../size/guide.mjs";
import { escapeRefused } from "../text-classes.mjs";

export const MAX_LISTED = 20;

const MAX_FILE_BYTES = 200_000;
const MAX_LINE_CHARS = 200;
const PER_RULE = /\b(?:PRs?|pull[- ]requests?)\s+(?:per|for\s+(?:each|every))\b/i;
const SKILL_NAME = /split|stack/i;
const OWN_SKILL = /^calmer(?:$|-)/i;
const TEMPLATE_NAMES = ["pull_request_template.md", "PULL_REQUEST_TEMPLATE.md"];
const REPO_PLACES = ["", ".github", "docs"];
const REPO_DOCUMENTS = ["AGENTS.md", ...["CONTRIBUTING.md"].flatMap((name) => REPO_PLACES.map((place) => join(place, name))), ...TEMPLATE_NAMES.flatMap((name) => REPO_PLACES.map((place) => join(place, name)))];
const TEMPLATE_FOLDERS = REPO_PLACES.map((place) => join(place, "PULL_REQUEST_TEMPLATE"));
const REPO_SKILLS = [".claude/skills", ".agents/skills"];
const ACCOUNT_SKILLS = [".claude/skills", ".codex/skills", ".agents/skills", ".omp/agent/skills"];

const isRule = (line) => PER_RULE.test(line) || sizeRuleLines([{ path: "", text: line }]).length > 0;
const clip = (text) => (text.length > MAX_LINE_CHARS ? `${text.slice(0, MAX_LINE_CHARS)}...` : text);

function readDocument(path) {
  try {
    const stat = statSync(path);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
    return { identity: `${stat.dev}:${stat.ino}`, text: readFileSync(path, "utf8") };
  } catch {
    return null;
  }
}

function entriesOf(folder) {
  try {
    return readdirSync(folder).sort();
  } catch {
    return [];
  }
}

function documentsOf({ root, accountHome }) {
  const found = [];
  for (const name of REPO_DOCUMENTS) found.push({ label: name, path: join(root, name) });
  for (const folder of TEMPLATE_FOLDERS) for (const name of entriesOf(join(root, folder)).filter((entry) => entry.endsWith(".md"))) found.push({ label: join(folder, name), path: join(root, folder, name) });
  const bases = [[root, REPO_SKILLS, ""], ...(accountHome === null ? [] : [[accountHome, ACCOUNT_SKILLS, "~/"]])];
  for (const [base, folders, prefix] of bases) {
    for (const folder of folders) for (const name of entriesOf(join(base, folder)).filter((entry) => SKILL_NAME.test(entry) && !OWN_SKILL.test(entry))) found.push({ label: `${prefix}${join(folder, name, "SKILL.md")}`, path: join(base, folder, name, "SKILL.md") });
  }
  return found;
}

function bodyLines(text) {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return lines.map((line, at) => ({ line, at }));
  const end = lines.findIndex((line, at) => at > 0 && line.trim() === "---");
  return lines.map((line, at) => ({ line, at })).slice(end < 0 ? 0 : end + 1);
}

function rulesOf(documents) {
  const seen = new Set();
  const rules = [];
  for (const { label, path } of documents) {
    const read = readDocument(path);
    if (read === null || seen.has(read.identity)) continue;
    seen.add(read.identity);
    for (const { line, at } of bodyLines(read.text)) {
      if (isRule(line)) rules.push(escapeRefused(`${label}:${at + 1}: ${clip(line.trim())} (Calmer gives way to this rule)`));
    }
  }
  return rules;
}

export function statusContextSplitChecks({ root, accountHome = null }) {
  const rules = rulesOf(documentsOf({ root, accountHome }));
  if (rules.length === 0) return [{ id: "size-rule", level: "ok", message: "no rule about pull request size was found in your own files, so Calmer's default applies" }];
  const listed = rules.slice(0, MAX_LISTED).map((message) => ({ id: "size-rule", level: "ok", message }));
  return rules.length > MAX_LISTED ? [...listed, { id: "size-rule", level: "ok", message: `and ${rules.length - MAX_LISTED} more rules that are not listed here` }] : listed;
}

export const doctorChecks = (ports) => statusContextSplitChecks({ root: ports.repoRoot ?? ports.cwd, accountHome: ports.account ?? null });
