import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORIES } from "../../plugins/calmer/skills/calmer/scripts/core/init/categories.mjs";
import { approvedItems, approvedTexts, avoidedTerms, lintHits, parseQuestion, tableRows, textsOf } from "./lib/copy-lint.mjs";
import { copy } from "./lib/flow.mjs";

const QUESTION_ID = /^Q\d+(\.\d+)*$/;
const OWNER_SKIPPED = "Q8.1";

test("every approved question is in the registry copy, unchanged, except the metrics question", () => {
  const approved = approvedItems();
  const loaded = copy();
  const ids = [...approved.keys()].filter((id) => QUESTION_ID.test(id) && id !== OWNER_SKIPPED);
  assert.ok(ids.length >= 40);
  assert.deepEqual([...loaded.questions.keys()].sort(), [...ids].sort());
  for (const id of ids) {
    const want = parseQuestion(approved.get(id));
    const got = loaded.questions.get(id);
    assert.equal(got.short, want.short, id);
    assert.equal(got.question, want.question, id);
    assert.equal(got.why, want.why, id);
    assert.deepEqual(got.extras ?? [], want.extras, id);
    assert.deepEqual(got.options.map((option) => [option.label, option.default === true, option.text]), want.options.map((option) => [option.label, option.default, option.text]), id);
  }
});

test("the metrics question stays in the approved file and out of the registry copy", () => {
  assert.ok(approvedItems().has(OWNER_SKIPPED));
  assert.equal(copy().questions.has(OWNER_SKIPPED), false);
  assert.equal(copy().menu.topics.some((topic) => /measuring/i.test(topic.label)), false);
});

test("the menu texts and both tables equal the approved copy", () => {
  const approved = approvedItems();
  const { menu } = copy();
  for (const [id, text] of Object.entries(menu.texts)) assert.equal(text, approved.get(id), id);
  const topics = tableRows(approved.get("TOPICS")).filter(([label]) => label !== "Measuring your work");
  assert.deepEqual(menu.topics.map((row) => [row.label, row.inside, row.example]), topics.map((row) => row.slice(0, 3)));
  assert.deepEqual(menu.overlap.map((row) => [row.topic, row.own, row.calmer]), tableRows(approved.get("QO-TOPICS")).map((row) => row.slice(0, 3)));
});

test("no registry text adds a term that the approved copy lists as avoided", () => {
  const terms = avoidedTerms();
  for (const term of ["posture", "preset", "authority", "scope"]) assert.ok(terms.includes(term), `${term} must be on the avoided list`);
  const registry = textsOf(copy());
  const tolerated = new Set(lintHits(approvedTexts(Object.keys(copy().menu.texts)), terms));
  assert.deepEqual(lintHits(registry, terms).filter((hit) => !tolerated.has(hit)), []);
  assert.deepEqual(lintHits(registry, ["posture", "preset"]), []);
});

test("the lint fails on a planted term and names the text", () => {
  const planted = textsOf(copy());
  planted.set("Q3.1#1", "Pick a preset for pull requests");
  planted.set("Q3.1#2", "A posture for your team");
  assert.deepEqual(lintHits(planted, avoidedTerms()).filter((hit) => /^Q3\.1#[12]:/.test(hit)), ["Q3.1#1: preset", "Q3.1#2: posture"]);
});

test("every question belongs to one of the seven categories, none to a metrics category", () => {
  const known = new Set(CATEGORIES.map((category) => category.id));
  assert.equal(known.size, 7);
  for (const question of copy().questions.values()) assert.ok(known.has(question.category), question.id);
});
