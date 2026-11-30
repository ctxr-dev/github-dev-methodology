import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  check, listingFailures, ownSkillNames, parseListing,
} from "../tools/openspec/guards/skills-exclusion.mjs";
import { makeFakeSkills, tempDir, writeOwnSkill } from "./fake-bins.mjs";

const REAL_LISTING = [
  "\u001b[?25l│",
  "◇  Local path validated",
  "\u001b[?25h\u001b[?25l│",
  "◇  Found 2 skills",
  "\u001b[?25h",
  "│",
  "◇  Available Skills",
  "│",
  "│    calmer",
  "│",
  "│      Own skill for the probe",
  "│",
  "│    openspec-apply-change",
  "│",
  "│      Implement tasks from an OpenSpec change. Use when the user says \"opsx apply\".",
  "",
  "│",
  "└  Use --skill <name> to install specific skills",
].join("\n");

function rootWithPin(skillsVersion = "1.9.0") {
  const root = tempDir("skills");
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "pin.json"), JSON.stringify({ skills: skillsVersion }));
  writeOwnSkill(root, "calmer");
  return root;
}

function withEnv(values, body) {
  const previous = Object.fromEntries(Object.keys(values).map((k) => [k, process.env[k]]));
  Object.assign(process.env, values);
  return Promise.resolve(body()).finally(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test("parseListing reads the skill names of a real listing, not their descriptions", () => {
  assert.deepEqual(parseListing(REAL_LISTING), ["calmer", "openspec-apply-change"]);
});

test("a listing with only the repository's own skill passes", () => {
  assert.deepEqual(listingFailures(["calmer"], ["calmer"]), []);
});

test("a leaked openspec skill fails and is named", () => {
  assert.deepEqual(
    listingFailures(["calmer", "openspec-explore"], ["calmer"]),
    ["skills add ./ --list offers openspec-explore"],
  );
});

test("an empty listing fails", () => {
  assert.deepEqual(listingFailures([], ["calmer"]), [
    "skills add ./ --list does not offer the repository's own skill calmer",
  ]);
});

test("a listing without the own skill fails even when no openspec skill is offered", () => {
  assert.deepEqual(listingFailures(["other"], ["calmer"]), [
    "skills add ./ --list does not offer the repository's own skill calmer",
  ]);
});

test("ownSkillNames reads name from every plugins/*/skills/*/SKILL.md", () => {
  const root = tempDir("own");
  writeOwnSkill(root, "calmer");
  writeOwnSkill(root, "second", "other");
  assert.deepEqual(ownSkillNames(root).sort(), ["calmer", "second"]);
});

test("a repository with no own skill fails", async () => {
  const root = tempDir("noown");
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "pin.json"), JSON.stringify({ skills: "1.9.0" }));
  const failures = await check({ root, skillsBin: makeFakeSkills() });
  assert.deepEqual(failures, ["no own skill found under plugins/*/skills/*/SKILL.md"]);
});

test("the real flow: own skill listed, nothing leaked", async () => {
  const failures = await withEnv({ FAKE_SKILLS: "calmer" }, () =>
    check({ root: rootWithPin(), skillsBin: makeFakeSkills() }));
  assert.deepEqual(failures, []);
});

test("the real flow: a leaked skill fails", async () => {
  const failures = await withEnv({ FAKE_SKILLS: "calmer,openspec-verify-change" }, () =>
    check({ root: rootWithPin(), skillsBin: makeFakeSkills() }));
  assert.deepEqual(failures, ["skills add ./ --list offers openspec-verify-change"]);
});

test("a skills binary of another version fails before listing", async () => {
  const failures = await check({ root: rootWithPin(), skillsBin: makeFakeSkills("1.10.0") });
  assert.deepEqual(failures, ["skills --version is 1.10.0, pin.json says 1.9.0"]);
});

test("a missing skills binary fails and does not throw", async () => {
  const failures = await check({ root: rootWithPin(), skillsBin: "/nonexistent/skills" });
  assert.deepEqual(failures, ["skills binary is missing or not runnable: /nonexistent/skills"]);
});

test("a failing listing command fails", async () => {
  const failures = await withEnv({ FAKE_SKILLS: "calmer", FAKE_SKILLS_EXIT: "1" }, () =>
    check({ root: rootWithPin(), skillsBin: makeFakeSkills() }));
  assert.match(failures[0], /skills add \.\/ --list failed \(exit 1\)/);
});
