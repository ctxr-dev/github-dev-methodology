import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cutLines } from "../drift/redact.mjs";
import { checkPostedText, loadPostedStyle, postedRules, renderPosted } from "../posted-text.mjs";
import { UPSTREAM_SLUG } from "./record.mjs";

const UPSTREAM_PAGE = `https://github.com/${UPSTREAM_SLUG}`;
const OUTPUT_LINES = 20;
const NO_TEST = "none, this is a documentation change";
const DOCS_LINE = "Not needed: this is a documentation change.";

export function loadTemplates(dir) {
  const text = (name) => readFileSync(join(dir, name), "utf8");
  return { pr: text("pr.md"), issue: text("issue.md"), titles: JSON.parse(text("titles.json")) };
}

export function versionsLine(bundle) {
  const system = [bundle.os.platform, bundle.os.release, bundle.os.arch].filter((part) => part !== null).join(" ");
  const parts = [`Calmer ${bundle.calmer.version ?? "unknown"}`, `${bundle.client.name} ${bundle.client.version ?? "unknown"}`, system, `Node ${bundle.node ?? "unknown"}`, `gh ${bundle.gh ?? "unknown"}`, `git ${bundle.git ?? "unknown"}`];
  return parts.join(", ");
}

const assistantOf = (text, bundle) => text.assistant?.trim() || (bundle.client.name === "unknown" ? "an AI assistant" : bundle.client.name);

function driftLine(bundle) {
  if (bundle.drift === null || bundle.drift.what === null) return "";
  const notes = bundle.drift.changelog === null ? "" : ` Notes: ${bundle.drift.changelog}`;
  return `The change in the tool: ${bundle.drift.what}${notes}`;
}

export function notRunText(record) {
  const lines = [...record.notRun.map(({ name, reason }) => `- ${name}: ${reason}`), ...record.problems.map((problem) => `- ${problem}`)];
  return lines.length === 0 ? "Nothing. Every step of the check ran here." : lines.join("\n");
}

function proofValues(proof) {
  if (proof.verdict === "docs-only") return { test_file: NO_TEST, red: DOCS_LINE, green: DOCS_LINE };
  return { test_file: proof.tests.join(" "), red: proof.red.line, green: proof.green.line };
}

export function renderPull({ templates, text, bundle, proof, record }) {
  const values = {
    wrong: text.wrong, changed: text.changed, ...proofValues(proof), drift: driftLine(bundle), record: record.block,
    not_run: notRunText(record), versions: versionsLine(bundle), assistant: assistantOf(text, bundle),
  };
  return { title: renderPosted(templates.titles.pull, { area: text.area, summary: text.summary }), body: renderPosted(templates.pr, values), draft: !record.complete };
}

export function renderIssue({ templates, text, bundle }) {
  const shown = cutLines(bundle.failing?.output ?? text.output ?? "", OUTPUT_LINES).text;
  const values = { happened: text.happened, expected: text.expected, steps: text.steps, output: shown === "" ? "no output" : shown, versions: versionsLine(bundle), assistant: assistantOf(text, bundle) };
  return { title: renderPosted(templates.titles.issue, { summary: text.summary }), body: renderPosted(templates.issue, values) };
}

export function lintContribution({ text, changelog, assertSendable, style = loadPostedStyle() }) {
  const upstreamUrls = [UPSTREAM_PAGE, changelog].filter((url) => typeof url === "string");
  return checkPostedText(text, postedRules(style, "contribution"), { upstreamUrls, assertSendable, repo: UPSTREAM_SLUG });
}
