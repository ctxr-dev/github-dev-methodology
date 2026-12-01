import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bindingOf } from "../../plugins/calmer/skills/calmer/scripts/core/init/questions.mjs";
import { schemaOf } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";
import { REPO, copy, realRegistry, world } from "./lib/flow.mjs";
import { REVIEWS_ON } from "./lib/reviews.mjs";
import { put } from "./lib/world.mjs";

const WHEN_REVIEWS_ARE_ON = { question: "Q4.1", options: ["reviewers"] };

const questionsOf = async (w, category) => (await w.run(["--categories", category, "--questions"])).data.questions;
const firstOf = async (w, category, id) => (await questionsOf(w, category)).find((item) => item.id === id);

async function onFlow(t) {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "flow"])]);
  return w;
}

async function onPrOnly(t) {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  return w;
}

async function agreed(w, args) {
  const pending = await w.run(args);
  assert.equal(pending.exit, 4);
  const applied = await w.run(["--apply", pending.data.preview.id]);
  assert.equal(applied.exit, 0);
}

test("every structure key names a registry row, and a row that names its question agrees with a question that names the row", () => {
  const rows = realRegistry().rows;
  const { questions } = copy();
  for (const question of [...questions.values()].filter((entry) => entry.key !== null && entry.key !== undefined)) assert.ok(rows.has(question.key), `${question.id} names ${question.key}`);
  for (const row of [...rows.values()].filter((entry) => entry.copy !== null)) {
    const question = questions.get(row.copy);
    assert.ok(question !== undefined, `${row.id} names ${row.copy}`);
    if (question.key !== null && question.key !== undefined) assert.equal(question.key, row.id, `${row.id} names ${row.copy}`);
  }
});

test("the structure binds the rows that work-items, change-host, reviewers-watch and authority added", () => {
  const bound = { "Q1.2": "plan.epic_marker", "Q1.3": "plan.milestone", "Q2.1": "acceptance.form", "Q2.2": "readiness.mode", "Q2.3": "issue_forms.generate", "Q3.7": "splitting.guide", "Q4.1": "review.enabled", "Q4.7": "review.mode", "Q4.9": "review.per_person_cap", "Q4.10": "wip.review_queue", "Q5.5": "permissions.write_fence" };
  for (const [id, key] of Object.entries(bound)) assert.equal(copy().questions.get(id).key, key, id);
  assert.deepEqual(copy().questions.get("Q3.7").values, { yes: "on", no: "off" });
  assert.deepEqual(copy().questions.get("Q4.1").values, { "ci-only": false, reviewers: true });
  assert.deepEqual(copy().questions.get("Q4.9").values, { warn: 5, none: "off" });
  assert.deepEqual(copy().questions.get("Q5.5").values, { block: true, allow: false });
});

test("every question is bound to a row", () => {
  const registry = realRegistry();
  const unbound = [...copy().questions.values()].filter((question) => bindingOf(registry, question) === null).map((question) => question.id);
  assert.deepEqual(unbound, []);
});

test("Q1.2 writes plan.epic_marker through label and type, and inherit deletes the key", async (t) => {
  const w = world(t, { identity: REPO, facts: { "epic-type-missing": true } });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "flow"])]);
  assert.equal((await w.run(["--answers", w.answer(["Q1.2", "type"])])).exit, 0);
  assert.equal(w.layer("repo").set["plan.epic_marker"], "type");
  assert.equal((await w.run(["--answers", w.answer(["Q1.2", "label"])])).exit, 0);
  assert.equal(w.layer("repo").set["plan.epic_marker"], "label");
  assert.equal((await w.run(["--answers", w.answer(["Q1.2", "epic"])])).exit, 2);
  await w.run(["--answers", w.answer(["Q1.2", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "plan.epic_marker"), false);
});

test("Q4.9 writes review.per_person_cap through warn, none and a typed number, and inherit deletes the key", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await w.run(REVIEWS_ON)).exit, 0);
  const stored = () => w.layer("repo")?.set["review.per_person_cap"];
  for (const [option, value] of [["none", "off"], ["warn", 5]]) {
    assert.equal((await w.run(["--answers", w.answer(["Q4.9", option])])).exit, 0, option);
    assert.equal(stored(), value, option);
  }
  assert.equal((await w.run(["--answers", JSON.stringify({ answers: [{ question: "Q4.9", option: "number", text: "3" }] })])).exit, 0);
  assert.equal(stored(), 3);
  assert.equal((await w.run(["--answers", JSON.stringify({ answers: [{ question: "Q4.9", option: "number", text: "0" }] })])).exit, 2);
  await w.run(["--answers", w.answer(["Q4.9", "inherit"])]);
  assert.equal(stored(), undefined);
});

test("every condition names a question that has a row, so no gate is left unapplied", () => {
  const registry = realRegistry();
  const { questions } = copy();
  for (const question of [...questions.values()].filter((entry) => entry.after !== undefined)) assert.notEqual(bindingOf(registry, questions.get(question.after.question)), null, `${question.id} waits for ${question.after.question}`);
});

test("every value that a question maps an option to is accepted by its row, and every mapped id is an option of the question", () => {
  const registry = realRegistry();
  for (const question of [...copy().questions.values()].filter((entry) => entry.values !== undefined)) {
    const accepts = schemaOf(bindingOf(registry, question).rows[0].type);
    const ids = question.options.map((option) => option.id);
    for (const [id, value] of Object.entries(question.values)) {
      assert.ok(ids.includes(id), `${question.id} maps ${id}`);
      assert.deepEqual(accepts(question.entry === undefined ? value : { [question.entry]: value }), [], `${question.id} maps ${id}`);
    }
  }
});

test("an entry is declared only on an object row, and an option that takes a number is an option of its question", () => {
  const registry = realRegistry();
  for (const question of copy().questions.values()) {
    if (question.entry !== undefined) {
      const { type } = bindingOf(registry, question).rows[0];
      assert.ok(type === "object" || type.type === "object", `${question.id} names an entry of ${question.key}`);
    }
    for (const [id, kind] of Object.entries(question.takes ?? {})) {
      assert.ok(question.options.some((option) => option.id === id), `${question.id} takes a number with ${id}`);
      assert.equal(kind, "number", `${question.id} takes a number with ${id}`);
    }
  }
});

test("Q3.7 writes splitting.guide through the yes and no ids, and inherit deletes the key", async (t) => {
  const w = world(t, { identity: REPO });
  assert.equal((await firstOf(w, "pull-requests", "Q3.7")).options[0].text, "Use Calmer's default: Yes, guide");
  assert.equal((await w.run(["--answers", w.answer(["Q3.7", "no"])])).exit, 0);
  assert.equal(w.layer("repo").set["splitting.guide"], "off");
  assert.equal((await w.run(["--answers", w.answer(["Q3.7", "yes"])])).exit, 0);
  assert.equal(w.layer("repo").set["splitting.guide"], "on");
  assert.equal((await w.run(["--answers", w.answer(["Q3.7", "on"])])).exit, 2);
  await w.run(["--answers", w.answer(["Q3.7", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "splitting.guide"), false);
});

test("the first option of Q3.7 names the answer of the place above, not the stored word", async (t) => {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q3.7", "no"])]);
  assert.equal((await firstOf(w, "pull-requests", "Q3.7")).options[0].text, "Keep what your defaults use: No, I have my own way");
});

test("Q3.7 is not asked once the size limit is off", async (t) => {
  const w = world(t, { identity: REPO });
  assert.equal((await w.run(["--answers", w.answer(["Q3.1", "off"], ["Q3.7", "no"])])).exit, 2);
  assert.equal((await w.run(["--answers", w.answer(["Q3.1", "block"], ["Q3.7", "no"])])).exit, 0);
  assert.deepEqual(w.layer("repo").set, { "size.mode": "block", "splitting.guide": "off" });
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

test("Q5.5 writes permissions.write_fence through block and allow once the user agrees, and inherit deletes the key", async (t) => {
  const w = world(t, { identity: REPO });
  assert.equal((await firstOf(w, "permissions", "Q5.5")).options[0].text, "Use Calmer's default: Block edits");
  const pending = await w.run(["--answers", w.answer(["Q5.5", "allow"])]);
  assert.equal(pending.exit, 4);
  assert.equal(w.layer("repo"), undefined);
  assert.equal((await w.run(["--apply", pending.data.preview.id])).exit, 0);
  assert.equal(w.layer("repo").set["permissions.write_fence"], false);
  assert.equal((await firstOf(w, "permissions", "Q5.5")).overridden, true);
  await agreed(w, ["--answers", w.answer(["Q5.5", "block"])]);
  assert.equal(w.layer("repo").set["permissions.write_fence"], true);
  assert.equal((await w.run(["--answers", w.answer(["Q5.5", "off"])])).exit, 2);
  await agreed(w, ["--answers", w.answer(["Q5.5", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "permissions.write_fence"), false);
});

test("the first option of Q5.5 names the answer of the place above", async (t) => {
  const w = world(t, { identity: REPO });
  await agreed(w, ["--layer", "global", "--answers", w.answer(["Q5.5", "allow"])]);
  assert.equal((await firstOf(w, "permissions", "Q5.5")).options[0].text, "Keep what your defaults use: Allow edits");
});

test("Q4.1 writes review.enabled through ci-only and reviewers, and inherit deletes the key", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await firstOf(w, "review", "Q4.1")).options[0].text, "Use Calmer's default: Automatic checks only");
  assert.equal((await w.run(["--answers", w.answer(["Q4.1", "reviewers"])])).exit, 0);
  assert.equal(w.layer("repo").set["review.enabled"], true);
  assert.equal((await w.run(["--answers", w.answer(["Q4.1", "ci-only"])])).exit, 0);
  assert.equal(w.layer("repo").set["review.enabled"], false);
  assert.equal((await w.run(["--answers", w.answer(["Q4.1", "true"])])).exit, 2);
  await w.run(["--answers", w.answer(["Q4.1", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "review.enabled"), false);
});

test("the review questions that need reviews on carry their condition and wait for Q4.1", async (t) => {
  const w = await onPrOnly(t);
  const gated = (await questionsOf(w, "review")).filter((item) => item.when !== undefined);
  assert.deepEqual(gated.map((item) => item.id), ["Q4.2", "Q4.3", "Q4.4", "Q4.5", "Q4.6", "Q4.6.1", "Q4.8", "Q4.9"]);
  for (const item of gated) assert.deepEqual(item.when, WHEN_REVIEWS_ARE_ON, item.id);
  const refused = await w.run(["--answers", w.answer(["Q4.2", "nobody"])]);
  assert.equal(refused.exit, 2);
  assert.match(refused.lines.join("\n"), /Q4\.2 is not asked after the answers given/);
  assert.equal((await w.run(["--answers", w.answer(["Q4.1", "reviewers"], ["Q4.2", "nobody"])])).exit, 0);
  assert.equal((await w.run(["--answers", w.answer(["Q4.2", "nobody"])])).exit, 0);
  await w.run(["--answers", w.answer(["Q4.1", "ci-only"])]);
  assert.equal((await w.run(["--answers", w.answer(["Q4.2", "nobody"])])).exit, 2);
});

test("a higher layer that turns reviews on lets the repository answer the reviewer questions", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await w.run(["--layer", "org", "--answers", w.answer(["Q4.1", "reviewers"])])).exit, 0);
  assert.equal((await w.run(["--answers", w.answer(["Q4.2", "nobody"])])).exit, 0);
  assert.equal((await w.run(["--answers", w.answer(["Q4.1", "inherit"], ["Q4.8", "warn"])])).exit, 0);
  assert.equal((await firstOf(w, "review", "Q4.1")).options[0].text, "Keep what acme uses: Yes, ask reviewers");
});

test("the review rule topic and Q4.1 meet on the real row: yours turns reviews off and Q4.1 waits for Calmer to decide", async (t) => {
  const w = await onPrOnly(t);
  put(join(w.account, ".agents/rules/rules.md"), "Every change needs a code review from the owners and must be approved.\n");
  const questions = (await w.run(["--categories", "review", "--questions"])).data.questions;
  assert.equal(questions[0].id, "overlap.review");
  assert.deepEqual(questions.find((item) => item.id === "Q4.1").when, { question: "overlap.review", options: ["calmer"] });
  assert.equal((await w.run(["--answers", w.answer(["overlap.review", "yours"])])).exit, 0);
  assert.equal(w.layer("repo").set["review.enabled"], false);
  const both = await w.run(["--answers", w.answer(["overlap.review", "yours"], ["Q4.1", "reviewers"])]);
  assert.equal(both.exit, 2);
  assert.match(both.lines.join("\n"), /overlap\.review and Q4\.1 both set review\.enabled/);
  assert.equal((await w.run(["--answers", w.answer(["overlap.review", "calmer"], ["Q4.1", "reviewers"])])).exit, 0);
  assert.equal(w.layer("repo").set["review.enabled"], true);
});

test("on branches-only none of Q4.1, Q4.7 and Q4.10 is asked, because each needs a change host", async (t) => {
  const w = world(t, { identity: REPO });
  for (const pair of [["Q4.1", "reviewers"], ["Q4.7", "advice"], ["Q4.10", "warn"]]) assert.equal((await w.run(["--answers", w.answer(pair)])).exit, 2, pair[0]);
});

test("the menu shows the answer to Q4.1 for the review category, and its mark follows the rows that hold an answer", async (t) => {
  const w = await onPrOnly(t);
  const review = async () => (await w.run(["--menu"])).data.categories.find((category) => category.id === "review");
  assert.deepEqual(await review().then(({ value, mark }) => [value, mark]), ["Automatic checks only", "inherited from Calmer's defaults"]);
  await w.run(["--layer", "global", "--answers", w.answer(["Q4.1", "reviewers"])]);
  assert.deepEqual(await review().then(({ value, mark }) => [value, mark]), ["Yes, ask reviewers", "inherited from your defaults"]);
  await w.run(["--answers", w.answer(["Q4.7", "must-fix"])]);
  assert.deepEqual(await review().then(({ value, mark, overridden }) => [value, mark, overridden]), ["Yes, ask reviewers", "overridden here", true]);
});
