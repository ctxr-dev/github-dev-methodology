import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/naming-engine.mjs";
import { loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { namingChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/naming-engine.mjs";
import { gitRefCheck } from "../../plugins/calmer/skills/calmer/scripts/core/naming/check.mjs";
import { answerFor } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { REPO_ROOT, SKILL_DIR, tmpDir, writeFiles } from "../seams/lib/tmp.mjs";
import { realGit } from "./lib/names.mjs";
import { readFileSync } from "node:fs";

const refCheck = gitRefCheck(realGit);
const registry = readFileSync(join(SKILL_DIR, "assets/registry/naming.json"), "utf8");
const cards = readFileSync(join(REPO_ROOT, "tests/fixtures/naming/cards.json"), "utf8");
const REGISTRY_PATH = "plugins/calmer/skills/calmer/assets/registry/naming.json";
const CARDS_PATH = "tests/fixtures/naming/cards.json";
const named = (name) => checks.find((entry) => entry.name === name);

test("the sinks folder loads without a naming file because the engine writes no file", () => {
  const { kinds } = loadSinks(join(SKILL_DIR, "assets/sinks"));
  assert.equal([...kinds.values()].filter((entry) => entry.slice === "naming-engine").length, 0);
});

test("the doctor lines are ok for the defaults, warn for a risky pattern and fail for a bad one", () => {
  const defaults = namingChecks({}, { refCheck });
  assert.deepEqual(defaults.map((line) => [line.id, line.level]), [["naming.branch", "ok"], ["naming.title", "ok"], ["naming.body", "ok"]]);
  const risky = namingChecks({ naming: { title: answerFor("title", "custom", "<title>") }, mergeStyle: "squash" }, { refCheck });
  assert.equal(risky[1].level, "warn");
  assert.match(risky[1].message, /no type: part/);
  const bad = namingChecks({ naming: { branch: { mode: "template", template: "<ticket>" } } }, { refCheck });
  assert.equal(bad[0].level, "fail");
  assert.match(bad[0].message, /unknown name: ticket/);
});

test("doctor runs no name check in own mode", () => {
  let calls = 0;
  const lines = namingChecks({ naming: { branch: { mode: "own" }, title: { mode: "own" }, body: { mode: "own" } } }, { refCheck: () => (calls += 1) });
  assert.equal(calls, 0);
  assert.deepEqual(lines.map((line) => line.level), ["ok", "ok", "ok"]);
  assert.match(lines[0].message, /own rules/);
});

test("the release checks pass on this repository", () => {
  assert.deepEqual(checks.map((entry) => entry.name), ["naming rows", "naming built-in text", "naming cards"]);
  for (const entry of checks) assert.deepEqual(entry.run(REPO_ROOT), [], entry.name);
});

test("the release check finds a missing row, an extra row, a missing field and a changed default", (t) => {
  const rows = JSON.parse(registry);
  const root = (changed) => {
    const dir = tmpDir(t, "naming-release-");
    writeFiles(dir, { [REGISTRY_PATH]: JSON.stringify(changed), [CARDS_PATH]: cards });
    return dir;
  };
  assert.deepEqual(named("naming rows").run(root(rows)), []);
  assert.match(named("naming rows").run(root(rows.slice(1))).join("; "), /naming.branch is missing/);
  assert.match(named("naming rows").run(root([...rows, { ...rows[0], id: "naming.types" }])).join("; "), /naming.types is not a naming row/);
  assert.match(named("naming rows").run(root(rows.map(({ copy, ...rest }) => rest))).join("; "), /has no field copy/);
  assert.match(named("naming rows").run(root(rows.map((row, at) => (at === 0 ? { ...row, default: { mode: "template", template: "calmer/<title>" } } : row)))).join("; "), /must default to/);
  assert.match(named("naming rows").run(tmpDir(t, "naming-empty-")).join("; "), /must be a list of rows/);
});

test("the release check finds a card list that lacks an option", (t) => {
  const dir = tmpDir(t, "naming-cards-");
  writeFiles(dir, { [CARDS_PATH]: JSON.stringify(JSON.parse(cards).filter((card) => card.option !== "own")) });
  assert.match(named("naming cards").run(dir).join("; "), /no card for the option own/);
  assert.match(named("naming cards").run(tmpDir(t, "naming-nocards-")).join("; "), /must be a list of cards/);
});
