import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkPostedText, loadPostedStyle, postedRules, renderPosted } from "../../plugins/calmer/skills/calmer/scripts/core/posted-text.mjs";
import { ROOT } from "../canary/harness.mjs";

const ASSETS = join(ROOT, "plugins/calmer/skills/calmer/assets/contribute");
const UPSTREAM = "https://github.com/ctxr-dev/calmer";
const AI_LINE = "Written with AI assistance.";
const PR_SECTIONS = ["What was wrong", "What I changed", "Red before and green after", "What I ran", "Not run here", "Versions", "Help from AI"];
const ISSUE_SECTIONS = ["What happened", "What I expected", "How to repeat it", "Tool output", "Versions", "Help from AI"];

const read = (path) => readFileSync(join(ROOT, path), "utf8");
const asset = (name) => readFileSync(join(ASSETS, name), "utf8");
const headings = (text) => text.split("\n").filter((line) => line.startsWith("## ")).map((line) => line.slice(3));
const noSecrets = async () => {};
const check = (text) => checkPostedText(text, postedRules(loadPostedStyle(), "contribution"), { repoUrl: UPSTREAM, upstreamUrls: [UPSTREAM], assertSendable: noSecrets });

const PR_SAMPLE = {
  wrong: "The check printed a wrong word when the report was empty.",
  changed: "The check now prints the right word. The test covers the empty case.",
  test_file: "tests/drift/report.test.mjs",
  red: "1 test failed.",
  green: "12 tests passed.",
  drift: "The tool change is described at " + UPSTREAM + "/releases/tag/v2.0.0.",
  record: "tree 3f9a1c2d7b5e4a60\ncheck passed, 412 tests",
  not_run: "Nothing was left out.",
  versions: "Calmer 2.0.0, Claude Code 2.1.324, Node 22.22.3, git 2.50.1, gh 2.104.0",
  assistant: "claude-code:claude-sonnet-5-5",
};
const ISSUE_SAMPLE = {
  happened: "The report command printed no text.",
  expected: "The report command prints one line for each change.",
  steps: "1. Run the report command.\n2. Read the output.",
  output: "no output",
  versions: PR_SAMPLE.versions,
  assistant: PR_SAMPLE.assistant,
};

test("the pull request template has the seven sections in order", () => {
  assert.deepEqual(headings(asset("pr.md")), PR_SECTIONS);
});

test("the issue template has the six sections in order", () => {
  assert.deepEqual(headings(asset("issue.md")), ISSUE_SECTIONS);
});

test("a rendered pull request body passes the rule set contribution", async () => {
  const found = await check(renderPosted(asset("pr.md"), PR_SAMPLE));
  assert.deepEqual(found.problems, []);
});

test("a rendered issue body passes the rule set contribution", async () => {
  const found = await check(renderPosted(asset("issue.md"), ISSUE_SAMPLE));
  assert.deepEqual(found.problems, []);
});

test("the template of the repository mirrors the pull request template", async () => {
  const mirror = read(".github/PULL_REQUEST_TEMPLATE.md");
  assert.deepEqual(headings(mirror), PR_SECTIONS);
  assert.ok(mirror.split("\n").includes(AI_LINE));
  const found = await check(mirror);
  assert.deepEqual(found.problems, []);
});

test("both asset templates carry the AI line as a line of its own", () => {
  for (const name of ["pr.md", "issue.md"]) assert.ok(asset(name).split("\n").includes(AI_LINE), name);
});

test("a body without the AI line is refused", async () => {
  const found = await check(renderPosted(asset("pr.md"), PR_SAMPLE).replace(AI_LINE, "Written by me."));
  assert.equal(found.ok, false);
  assert.ok(found.problems.some((problem) => problem.includes("required line")));
});

test("a second fenced block is refused", async () => {
  const found = await check(renderPosted(asset("pr.md"), PR_SAMPLE) + "\n```text\nmore\n```\n");
  assert.equal(found.ok, false);
  assert.ok(found.problems.some((problem) => problem.includes("fenced blocks")));
});

test("a tree id in the prose is refused, so the record stays in the one block", async () => {
  const found = await check(renderPosted(asset("pr.md"), { ...PR_SAMPLE, changed: "The tree 3f9a1c2d7b5e4a60 was checked." }));
  assert.equal(found.ok, false);
});

test("a link outside the upstream is refused", async () => {
  const found = await check(renderPosted(asset("pr.md"), { ...PR_SAMPLE, wrong: "See https://example.test/page for details." }));
  assert.equal(found.ok, false);
});

test("the issue form has the same fields as the issue template, in order", () => {
  const form = read(".github/ISSUE_TEMPLATE/bug.yml");
  const labels = [...form.matchAll(/^ {6}label: (.+)$/gm)].map((match) => match[1]);
  assert.deepEqual(labels, ISSUE_SECTIONS);
  const ids = [...form.matchAll(/^ {4}id: (\w+)$/gm)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(form, /^name: .+$/m);
  assert.match(form, /^description: .+$/m);
});

test("the issue chooser closes blank issues and points to private reporting", () => {
  const config = read(".github/ISSUE_TEMPLATE/config.yml");
  assert.match(config, /^blank_issues_enabled: false$/m);
  assert.ok(config.includes(UPSTREAM + "/security/advisories/new"));
});

test("the titles are fixed in one asset", () => {
  const titles = JSON.parse(asset("titles.json"));
  assert.equal(titles.pull, "fix({area}): {summary}");
  assert.equal(renderPosted(titles.pull, { area: "drift", summary: "print the right word" }), "fix(drift): print the right word");
});
