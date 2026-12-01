import assert from "node:assert/strict";
import { test } from "node:test";
import { setKey } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { layered } from "../../plugins/calmer/skills/calmer/scripts/core/registry/resolve.mjs";
import { REPO, realRegistry, world } from "./lib/flow.mjs";

const ROW = realRegistry().rows.get("review.mode");
const DEFAULTS = { human: "blocking", team: "blocking", bot: "advisory" };
const effective = (w) => layered([w.layer("global"), w.layer("org"), w.layer("repo")].filter(Boolean), ROW).value;
const firstOf = async (w, id = "Q4.7") => (await w.run(["--categories", "review", "--questions"])).data.questions.find((item) => item.id === id);
const seed = (w, scope, value) => setKey({ ...w.base, home: w.home, atomic: w.atomic, scope, key: "review.mode", value });

async function onPrOnly(t) {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  return w;
}

test("Q4.7 writes the bot entry of review.mode through advice, must-fix and approval", async (t) => {
  const w = await onPrOnly(t);
  for (const [option, stored] of [["must-fix", "gate"], ["approval", "approvals_count"], ["advice", "advisory"]]) {
    assert.equal((await w.run(["--answers", w.answer(["Q4.7", option])])).exit, 0, option);
    assert.deepEqual(w.layer("repo").set["review.mode"], { bot: stored }, option);
    assert.deepEqual(effective(w), { ...DEFAULTS, bot: stored }, option);
  }
});

test("Q4.7 keeps the other entries that the layer already holds", async (t) => {
  const w = await onPrOnly(t);
  await seed(w, "repo", { human: "advisory", bot: "gate" });
  assert.equal((await w.run(["--answers", w.answer(["Q4.7", "approval"])])).exit, 0);
  assert.deepEqual(w.layer("repo").set["review.mode"], { human: "advisory", bot: "approvals_count" });
});

test("inherit removes only the bot entry, and removes the key when nothing else is left in the layer", async (t) => {
  const w = await onPrOnly(t);
  await seed(w, "repo", { human: "advisory", bot: "gate" });
  assert.equal((await w.run(["--answers", w.answer(["Q4.7", "inherit"])])).exit, 0);
  assert.deepEqual(w.layer("repo").set["review.mode"], { human: "advisory" });
  await w.run(["--answers", w.answer(["Q4.7", "must-fix"])]);
  await seed(w, "repo", { bot: "gate" });
  assert.equal((await w.run(["--answers", w.answer(["Q4.7", "inherit"])])).exit, 0);
  assert.equal(Object.hasOwn(w.layer("repo").set, "review.mode"), false);
  assert.equal((await w.run(["--answers", w.answer(["Q4.7", "inherit"])])).exit, 0);
});

test("a stored word is not an option id, and nothing is written", async (t) => {
  const w = await onPrOnly(t);
  for (const option of ["advisory", "gate", "approvals_count", "blocking"]) {
    const refused = await w.run(["--answers", w.answer(["Q4.7", option])]);
    assert.equal(refused.exit, 2, option);
    assert.match(refused.lines.join("\n"), /not an option id/);
  }
  assert.equal(w.layer("repo"), undefined);
});

test("the first option names the bot entry of the place above, and the question is overridden only by its own entry", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await firstOf(w)).options[0].text, "Use Calmer's default: Advice only");
  await w.run(["--layer", "org", "--answers", w.answer(["Q4.7", "approval"])]);
  assert.equal((await firstOf(w)).options[0].text, "Keep what acme uses: Counts as approval");
  await seed(w, "repo", { human: "advisory" });
  assert.equal((await firstOf(w)).overridden, false);
  await w.run(["--answers", w.answer(["Q4.7", "must-fix"])]);
  const again = await firstOf(w);
  assert.equal(again.overridden, true);
  assert.equal(again.options.find((option) => option.default)?.id, "advice");
});

test("Q4.7 is asked with reviews off, and a repository answer wins over the organization", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await firstOf(w)).when, undefined);
  await w.run(["--layer", "org", "--answers", w.answer(["Q4.7", "must-fix"])]);
  await w.run(["--answers", w.answer(["Q4.7", "advice"])]);
  assert.equal(effective(w).bot, "advisory");
  assert.equal(w.layer("org").set["review.mode"].bot, "gate");
});

test("another entry of the row does not make the review category look overridden, and the bot entry does", async (t) => {
  const w = await onPrOnly(t);
  const review = async () => (await w.run(["--menu"])).data.categories.find((category) => category.id === "review");
  await seed(w, "repo", { human: "advisory" });
  assert.deepEqual(await review().then(({ mark, overridden }) => [mark, overridden]), ["inherited from Calmer's defaults", false]);
  await w.run(["--answers", w.answer(["Q4.7", "must-fix"])]);
  assert.deepEqual(await review().then(({ mark, overridden }) => [mark, overridden]), ["overridden here", true]);
});

test("a layer above that holds another entry of the row is not named as the place of the bot entry, and one that holds the bot entry is", async (t) => {
  const w = await onPrOnly(t);
  const mark = async () => (await w.run(["--menu"])).data.categories.find((category) => category.id === "review").mark;
  await seed(w, "global", { human: "advisory" });
  assert.equal(await mark(), "inherited from Calmer's defaults");
  assert.equal((await firstOf(w)).options[0].text, "Use Calmer's default: Advice only");
  await seed(w, "global", { human: "advisory", bot: "gate" });
  assert.equal(await mark(), "inherited from your defaults");
  assert.equal((await firstOf(w)).options[0].text, "Keep what your defaults use: Must fix first");
});
