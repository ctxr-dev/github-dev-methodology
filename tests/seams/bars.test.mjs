import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./lib/tmp.mjs";

const BARS_FILE = join(REPO_ROOT, "evals/BARS.md");
const BAR_IDS = {
  G1: ["G1.1", "G1.2", "G1.3", "G1.4", "G1.5"],
  G2: ["G2.1", "G2.2"],
  G3: ["G3.1", "G3.2", "G3.3"],
  G4: ["G4.1"],
  G5: ["G5"],
};
const LABELS = ["Measures", "Clients", "Runs per client", "Confidence", "Controls", "Exit 3"];
const COUNT = /\d+ of \d+/;

const readBars = () => readFileSync(BARS_FILE, "utf8");
const labelled = (section, label) => section.lines.filter((line) => new RegExp(`^- ${label}\\b`).test(line));

function parse(text) {
  const [top, ...parts] = text.split(/^## /m);
  const sections = parts.map((part) => {
    const [heading, ...lines] = part.split("\n");
    return { heading, id: /^G\d+\b/.exec(heading)?.[0] ?? null, lines };
  });
  return { top, evals: sections.filter((section) => section.id !== null) };
}

function topProblems({ top }) {
  const problems = [];
  if (!/committed before any run/i.test(top)) problems.push("the top does not say that the bars are committed before any run");
  if (!/not tuned after a failed run/i.test(top)) problems.push("the top does not say that a bar is not tuned after a failed run");
  return problems;
}

function sectionProblems({ evals }) {
  const ids = evals.map((section) => section.id);
  const problems = ids.join(",") === Object.keys(BAR_IDS).join(",") ? [] : [`the eval sections are ${ids.join(", ") || "none"}`];
  for (const section of evals) if (!/^G\d+ \S/.test(section.heading)) problems.push(`${section.id} has no name in its heading`);
  return problems;
}

function labelProblems({ evals }) {
  return evals.flatMap((section) => LABELS.filter((label) => labelled(section, label).length === 0).map((label) => `${section.id} has no ${label} line`));
}

function thresholdProblems({ evals }) {
  return evals.flatMap((section) => {
    const lines = labelled(section, "Threshold");
    const missing = (BAR_IDS[section.id] ?? []).filter((id) => !lines.some((line) => line.startsWith(`- Threshold ${id}:`)));
    return [
      ...(lines.length === 0 ? [`${section.id} has no Threshold line`] : []),
      ...lines.filter((line) => !COUNT.test(line)).map((line) => `${section.id} has a threshold with no count: ${line}`),
      ...missing.map((id) => `${section.id} has no threshold line for ${id}`),
    ];
  });
}

function canned({ top = "These bars are committed before any run. They are not tuned after a failed run.", ids = Object.keys(BAR_IDS), drop = null, threshold = "1 of 2 runs" } = {}) {
  const section = (id) => [
    `## ${id} Name`,
    ...LABELS.filter((label) => label !== drop).map((label) => `- ${label}: text`),
    ...(BAR_IDS[id] ?? [id]).map((bar) => `- Threshold ${bar}: ${threshold}.`),
    "",
  ];
  return [`# Eval bars`, "", top, "", ...ids.flatMap(section)].join("\n");
}

test("the bars file exists and is not empty", () => {
  assert.ok(existsSync(BARS_FILE), "evals/BARS.md is missing");
  assert.ok(readBars().trim().length > 0);
});

test("the top states that the bars are committed before any run and are not tuned after a failed run", () => {
  assert.deepEqual(topProblems(parse(readBars())), []);
});

test("there is one section for each of G1 to G5, in order, each with a name", () => {
  assert.deepEqual(sectionProblems(parse(readBars())), []);
});

test("every eval section holds its measure, clients, runs, confidence rule, controls and exit 3 lines", () => {
  assert.deepEqual(labelProblems(parse(readBars())), []);
});

test("every eval section has a threshold line with a count for each bar of the plan", () => {
  assert.deepEqual(thresholdProblems(parse(readBars())), []);
});

test("a complete canned file passes every check", () => {
  const parsed = parse(canned());
  assert.deepEqual([...topProblems(parsed), ...sectionProblems(parsed), ...labelProblems(parsed), ...thresholdProblems(parsed)], []);
});

test("a top without the no-tuning rule is found", () => {
  assert.equal(topProblems(parse(canned({ top: "These bars are committed before any run." }))).length, 1);
  assert.equal(topProblems(parse(canned({ top: "Nothing here." }))).length, 2);
});

test("the no-tuning rule below the first section is not at the top", () => {
  const late = canned({ top: "Intro." }).replace("## G1 Name", "## Rules\n\nCommitted before any run. Not tuned after a failed run.\n\n## G1 Name");
  assert.equal(topProblems(parse(late)).length, 2);
});

test("a missing eval section, an extra one and a wrong order are found", () => {
  assert.match(sectionProblems(parse(canned({ ids: ["G1", "G2", "G4", "G5"] })))[0], /G1, G2, G4, G5/);
  assert.match(sectionProblems(parse(canned({ ids: [...Object.keys(BAR_IDS), "G6"] })))[0], /G6/);
  assert.equal(sectionProblems(parse(canned({ ids: ["G2", "G1", "G3", "G4", "G5"] }))).length, 1);
  assert.equal(sectionProblems(parse("# T\n\n## G1\n- x\n")).length, 2);
});

test("a section without one of the labelled lines is found", () => {
  for (const label of LABELS) assert.equal(labelProblems(parse(canned({ drop: label }))).length, Object.keys(BAR_IDS).length, label);
});

test("a threshold line without a count, and a bar without a threshold line, are found", () => {
  assert.equal(thresholdProblems(parse(canned({ threshold: "no digits here" }))).length, Object.values(BAR_IDS).flat().length);
  const lacking = canned().replace("- Threshold G3.2: 1 of 2 runs.\n", "");
  assert.deepEqual(thresholdProblems(parse(lacking)), ["G3 has no threshold line for G3.2"]);
  const none = canned().replace(/- Threshold G4\.1: .*\n/, "");
  assert.deepEqual(thresholdProblems(parse(none)), ["G4 has no Threshold line", "G4 has no threshold line for G4.1"]);
});
