import assert from "node:assert/strict";
import { test } from "node:test";
import { REPO, copy, realRegistry, world } from "./lib/flow.mjs";

const questionsOf = async (w, category) => (await w.run(["--categories", category, "--questions"])).data.questions;
const firstOf = async (w, category, id) => (await questionsOf(w, category)).find((item) => item.id === id);

async function onFlow(t) {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "flow"])]);
  return w;
}

test("every structure key names a registry row, and every row that names its question is bound by that key", () => {
  const rows = realRegistry().rows;
  const questions = [...copy().questions.values()];
  for (const question of questions.filter((entry) => entry.key !== null && entry.key !== undefined)) assert.ok(rows.has(question.key), `${question.id} names ${question.key}`);
  for (const row of [...rows.values()].filter((entry) => entry.copy !== null)) assert.equal(copy().questions.get(row.copy)?.key, row.id, `${row.id} names ${row.copy}`);
});

test("the milestone and task-quality questions write the rows that work-items added", async (t) => {
  const w = await onFlow(t);
  const result = await w.run(["--answers", w.answer(["Q1.3", "planned"], ["Q2.1", "commands"], ["Q2.2", "block"], ["Q2.3", "yes"])]);
  assert.equal(result.exit, 0);
  assert.deepEqual(w.layer("repo").set, { "plan.milestone": "planned", "acceptance.form": "commands", "readiness.mode": "block", "issue_forms.generate": "yes" });
});

test("each of those questions inherits again by deleting its key from this layer", async (t) => {
  const w = await onFlow(t);
  await w.run(["--answers", w.answer(["Q1.3", "any"], ["Q2.1", "scenarios"], ["Q2.2", "ask"], ["Q2.3", "no"])]);
  assert.equal(Object.keys(w.layer("repo").set).length, 4);
  const result = await w.run(["--answers", w.answer(["Q1.3", "inherit"], ["Q2.1", "inherit"], ["Q2.2", "inherit"], ["Q2.3", "inherit"])]);
  assert.equal(result.exit, 0);
  assert.deepEqual(w.layer("repo").set, {});
});

test("an option that is not one of the row's values is refused and nothing is written", async (t) => {
  const w = await onFlow(t);
  for (const [question, option] of [["Q1.3", "always"], ["Q2.1", "scenarios+commands"], ["Q2.2", "strict"], ["Q2.3", "maybe"]]) {
    const refused = await w.run(["--answers", w.answer([question, option])]);
    assert.equal(refused.exit, 2, question);
    assert.match(refused.lines.join("\n"), /not an option id/);
  }
  assert.equal(w.layer("repo"), undefined);
});

test("the first option names the value that applies now, and an override shows as overridden", async (t) => {
  const w = await onFlow(t);
  assert.equal((await firstOf(w, "task-quality", "Q2.2")).options[0].text, "Use Calmer's default: Warn only");
  await w.run(["--answers", w.answer(["Q2.2", "block"])]);
  const again = await firstOf(w, "task-quality", "Q2.2");
  assert.equal(again.overridden, true);
  assert.equal(again.options.find((option) => option.default)?.id, "warn");
  await w.run(["--layer", "org", "--answers", w.answer(["Q1.3", "planned"])]);
  assert.equal((await firstOf(w, "work-split", "Q1.3")).options[0].text, "Keep what acme uses: Only for planned releases");
});

test("on a profile with no work items none of the four is asked", async (t) => {
  const w = world(t, { identity: REPO });
  const work = (await questionsOf(w, "work-split")).map((item) => item.id);
  assert.equal(work.includes("Q1.3"), false);
  assert.equal((await w.run(["--answers", w.answer(["Q2.2", "block"])])).exit, 2);
});
