import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { SKILL, load } from "./lib/load.mjs";

const { loadRegistry } = await load("core/registry/load.mjs");
const { DEFAULT_FORM, FORMS } = await load("core/acceptance/rules.mjs");
const { MODES } = await load("core/acceptance/readiness.mjs");

const registry = loadRegistry(join(SKILL, "assets", "registry"));
const rowOf = (id) => registry.rows.get(id);
const copyOf = (file, question) => JSON.parse(readFileSync(join(SKILL, "assets", "registry", "copy", file), "utf8"))[question];
const optionIds = (file, question) => copyOf(file, question).options.map((option) => option.id).filter((id) => id !== "inherit");
const markedDefault = (file, question) => copyOf(file, question).options.find((option) => option.default === true).id;

const ROWS = [
  { id: "acceptance.form", file: "q2-task-quality.json", question: "Q2.1", category: "task-quality" },
  { id: "readiness.mode", file: "q2-task-quality.json", question: "Q2.2", category: "task-quality" },
  { id: "issue_forms.generate", file: "q2-task-quality.json", question: "Q2.3", category: "task-quality" },
  { id: "plan.milestone", file: "q1-work-split.json", question: "Q1.3", category: "work-structure" },
  { id: "plan.epic_marker", file: "q1-work-split.json", question: "Q1.2", category: "work-structure" },
];

test("the four rows load through the registry and need the work-item capability", () => {
  for (const { id, category } of ROWS) {
    const row = rowOf(id);
    assert.ok(row, id);
    assert.equal(row.category, category);
    assert.deepEqual(row.requires, ["work-items"]);
    assert.deepEqual(row.layers, ["global", "org", "repo"]);
  }
  assert.equal(registry.files.get("acceptance.form"), "task-quality.json");
});

test("each row lists the option ids of its approved init question and defaults to the marked one", () => {
  for (const { id, file, question } of ROWS) {
    const row = rowOf(id);
    assert.deepEqual(row.type.enum, optionIds(file, question), id);
    assert.equal(row.default, markedDefault(file, question), id);
    assert.equal(row.copy, question);
  }
});

test("the code reads the same values the rows allow", () => {
  assert.deepEqual([...FORMS], rowOf("acceptance.form").type.enum);
  assert.equal(DEFAULT_FORM, rowOf("acceptance.form").default);
  assert.deepEqual(Object.keys(MODES).sort(), [...rowOf("readiness.mode").type.enum].sort());
  assert.equal(rowOf("readiness.mode").default, "warn");
  assert.equal(rowOf("plan.milestone").default, "never");
});
