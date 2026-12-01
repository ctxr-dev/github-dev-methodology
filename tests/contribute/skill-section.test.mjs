import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROOT } from "../canary/harness.mjs";

const SKILL_DIR = join(ROOT, "plugins/calmer/skills/calmer");
const read = (path) => readFileSync(join(SKILL_DIR, path), "utf8");
const MAX_REFERENCE_LINES = 120;

function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.indexOf(heading);
  assert.ok(start >= 0, `${heading} is missing`);
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start, end < 0 ? lines.length : end).join("\n").trim();
}

const countLines = (text) => text.split("\n").length;

test("the reference stays within its cap", () => {
  const lines = countLines(read("references/contributing.md").replace(/\n$/, ""));
  assert.ok(lines <= MAX_REFERENCE_LINES, `${lines} lines`);
});

test("the Contribute section of SKILL.md is about ten lines", () => {
  const lines = countLines(section(read("SKILL.md"), "## Contribute"));
  assert.ok(lines >= 6 && lines <= 14, `${lines} lines`);
});

test("the section carries the six rules of the flow", () => {
  const text = section(read("SKILL.md"), "## Contribute").toLowerCase();
  for (const phrase of ["only when the user asks", "references/contributing.md", "question tool", "exactly as calmer printed it", "calmer contribute send --apply <id>", "plain-language skill", "line that says an ai helped", "other repositories", "close"]) {
    assert.ok(text.includes(phrase), phrase);
  }
});

test("the reference names the three forms and the apply rule", () => {
  const text = read("references/contributing.md");
  for (const phrase of ["calmer contribute [--from-drift <id>] [--distinct <n>]", "calmer contribute start", "calmer contribute send [--issue-only] [--apply <id>]", "directly after `send`"]) {
    assert.ok(text.includes(phrase), phrase);
  }
});

test("a section cut out of SKILL.md is found missing", () => {
  const cut = read("SKILL.md").replace("## Contribute", "## Something else");
  assert.throws(() => section(cut, "## Contribute"));
});

test("the reference uses the approved copy asset and never a copy of its words", () => {
  const text = read("references/contributing.md");
  assert.ok(text.includes("assets/contribute/copy.json"));
  assert.ok(!text.includes("Nothing is sent until you have read it"));
});
