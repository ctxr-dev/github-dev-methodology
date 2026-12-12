import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { ROOT } from "../canary/harness.mjs";

const FILES = ["CONTRIBUTING.md", "SECURITY.md", "docs/contribute.md", "docs/dev/outside-pull-requests.md", ".github/PULL_REQUEST_TEMPLATE.md", ".github/ISSUE_TEMPLATE/bug.yml", ".github/ISSUE_TEMPLATE/config.yml"];
const LINK = /\]\(([^)#\s]+)(?:#[^)\s]*)?\)/g;

const read = (path) => readFileSync(join(ROOT, path), "utf8");
const lineCount = (path) => read(path).replace(/\n$/, "").split("\n").length;

test("every outside contribution file exists", () => {
  assert.deepEqual(FILES.filter((path) => !existsSync(join(ROOT, path))), []);
});

test("CONTRIBUTING.md is about 80 lines", () => {
  const lines = lineCount("CONTRIBUTING.md");
  assert.ok(lines >= 40 && lines <= 100, `${lines} lines`);
});

test("SECURITY.md names private vulnerability reporting and the address of the report page", () => {
  const text = read("SECURITY.md");
  assert.match(text, /private vulnerability reporting/i);
  assert.ok(text.includes("https://github.com/ctxr-dev/calmer/security/advisories/new"));
});

test("every relative link of the new documents resolves", () => {
  const broken = [];
  for (const path of FILES.filter((file) => file.endsWith(".md"))) {
    for (const match of read(path).matchAll(LINK)) {
      if (/^[a-z]+:/i.test(match[1])) continue;
      if (!existsSync(join(ROOT, dirname(path), match[1]))) broken.push(`${path} -> ${match[1]}`);
    }
  }
  assert.deepEqual(broken, []);
});

test("CONTRIBUTING.md states the rules that the flow checks", () => {
  const text = read("CONTRIBUTING.md");
  for (const phrase of ["Written with AI assistance.", "Assisted-by", "Signed-off-by", "no CLA", "noreply", "UTC", "400 changed lines and 20 files", "Do not archive", "npm run check", "SECURITY.md"]) {
    assert.ok(text.toLowerCase().includes(phrase.toLowerCase()), phrase);
  }
});

test("the maintainer routine fetches the head, checks it itself and never trusts the contributor record", () => {
  const text = read("docs/dev/outside-pull-requests.md");
  for (const phrase of ["git fetch origin pull/N/head", "npm run check", "npm run merge -- N", "never trusted", "owner-merge", "private vulnerability reporting", "not run, with the reason"]) {
    assert.ok(text.includes(phrase), phrase);
  }
});

test("the user guide says that nothing is sent before the user says yes, and names the three commands", () => {
  const text = read("docs/contribute.md");
  for (const phrase of ["nothing is sent until you say yes", "calmer contribute start", "calmer contribute send [--issue-only] --text-file <file> [<key>]", "calmer contribute send --apply <id>", "[--from-drift <id>] [--distinct <n>]"]) {
    assert.ok(text.includes(phrase), phrase);
  }
});

test("R3-SU-3 and D852: the guide, CONTRIBUTING.md and the contribute reference say that the fix is worked on in the folder for working copies and that nothing is written outside ~/.calmer except there", () => {
  const guide = read("docs/contribute.md");
  assert.ok(guide.includes("works in a separate copy in the folder for your working copies."), "step 5 of the guide");
  assert.ok(guide.includes("write anywhere except `~/.calmer` and the folder for your working copies."), "the list of what Calmer will not do");
  assert.ok(!guide.includes("write outside `~/.calmer`."), "the old promise is still there");
  assert.ok(read("CONTRIBUTING.md").includes("It works in a separate copy in the folder for your working copies"), "CONTRIBUTING.md");
  const reference = read("plugins/calmer/skills/calmer/references/contributing.md");
  assert.ok(reference.includes("The clone lives under `~/.calmer` and the working copy in the folder for the user's working copies"), "the contribute reference");
});
