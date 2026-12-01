import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/selfheal-drift.mjs";
import { REPO_ROOT, tmpDir } from "../seams/lib/tmp.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const byName = (name) => checks.find((check) => check.name === name);
const NAMES = ["selfheal-drift rows", "selfheal-drift user-visible words", "selfheal-drift stated limit text", "selfheal-drift sink kinds", "selfheal-drift documents"];

const COPIED = ["assets/contracts", "assets/drift-copy", "assets/sinks", "assets/documents", "scripts/providers/github/contracts/github.json", "scripts/providers/github/contracts/contribute.json"];

function copyOfSkill(t) {
  const root = tmpDir(t, "drift-release-");
  for (const path of COPIED) {
    mkdirSync(dirname(join(root, SKILL, path)), { recursive: true });
    cpSync(join(REPO_ROOT, SKILL, path), join(root, SKILL, path), { recursive: true });
  }
  return root;
}

const edit = (root, path, change) => writeFileSync(join(root, path), change(readFileSync(join(root, path), "utf8")));

function removeDocuments(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) removeDocuments(join(dir, entry.name));
    else if (entry.name.endsWith(".graphql")) rmSync(join(dir, entry.name));
  }
}

test("every selfheal-drift release check passes on this repository", async () => {
  assert.deepEqual(checks.map((check) => check.name), NAMES);
  for (const check of checks) assert.deepEqual(await check.run(REPO_ROOT), [], check.name);
});

test("a row with a broken field fails the rows check and names the row", async (t) => {
  const root = copyOfSkill(t);
  edit(root, `${SKILL}/assets/contracts/git.json`, (text) => text.replace(/"changelog": "https:[^"]*"/, '"changelog": "not a link"'));
  const problems = await byName("selfheal-drift rows").run(root);
  assert.ok(problems.some((problem) => problem.includes("changelog link missing")), problems.join("; "));
});

test("a GitHub row that the provider owns is checked as well", async (t) => {
  const root = copyOfSkill(t);
  edit(root, `${SKILL}/scripts/providers/github/contracts/github.json`, (text) => text.replace('"tier": "session"', '"tier": "never"'));
  const problems = await byName("selfheal-drift rows").run(root);
  assert.ok(problems.some((problem) => problem.includes("unknown tier never")), problems.join("; "));
});

test("a row of the contribute contract is checked as well, in its fields and in its words", async (t) => {
  const root = copyOfSkill(t);
  const path = `${SKILL}/scripts/providers/github/contracts/contribute.json`;
  edit(root, path, (text) => text.replace('"tier": "doctor"', '"tier": "never"'));
  assert.ok((await byName("selfheal-drift rows").run(root)).some((problem) => problem.includes("unknown tier never")));
  const wordy = copyOfSkill(t);
  edit(wordy, path, (text) => text.replace('"what": "Calmer asked', '"what": "The payload that Calmer asked'));
  assert.ok((await byName("selfheal-drift user-visible words").run(wordy)).some((problem) => problem.includes("The payload that Calmer asked")));
});

test("an internal word in a row's plain text or in the copy fails the words check and shows the text", async (t) => {
  const rowRoot = copyOfSkill(t);
  edit(rowRoot, `${SKILL}/assets/contracts/git.json`, (text) => text.replace(/"what": "([^"]*)"/, '"what": "The payload of $1"'));
  assert.ok((await byName("selfheal-drift user-visible words").run(rowRoot)).some((problem) => problem.includes("The payload of")));
  const copyRoot = copyOfSkill(t);
  edit(copyRoot, `${SKILL}/assets/drift-copy/copy.json`, (text) => text.replace("Not now", "Not now, the hook says so"));
  assert.ok((await byName("selfheal-drift user-visible words").run(copyRoot)).some((problem) => problem.includes("the hook says so")));
});

test("a stated limit that lacks a claim fails the limit check and names the claim", async (t) => {
  for (const claim of ["1 in 5 changes before harm", "3 in 5", "inline fallback check", "evals"]) {
    const root = copyOfSkill(t);
    edit(root, `${SKILL}/assets/drift-copy/limit.json`, (text) => text.replace(claim, "x"));
    const problems = await byName("selfheal-drift stated limit text").run(root);
    assert.deepEqual(problems, [`the stated limit does not say: ${claim}`]);
  }
});

test("a sink file without the state or report kind fails the sink check", async (t) => {
  const root = copyOfSkill(t);
  rmSync(join(root, SKILL, "assets/sinks/selfheal-drift.json"));
  const problems = await byName("selfheal-drift sink kinds").run(root);
  assert.deepEqual(problems, ["no sink file maps the kind drift-state", "no sink file maps the kind drift-report"]);
});

test("a tree with no GraphQL document fails the documents check", async (t) => {
  const root = copyOfSkill(t);
  removeDocuments(join(root, SKILL, "assets/documents"));
  assert.deepEqual(await byName("selfheal-drift documents").run(root), ["no shipped GraphQL document is found for the document check"]);
});
