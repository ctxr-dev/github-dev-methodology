import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenLine } from "../../plugins/calmer/skills/calmer/scripts/core/init/token-line.mjs";
import { calmer } from "./lib/dispatch.mjs";
import { REPO, fullRegistry, world } from "./lib/flow.mjs";

const PLAIN = tokenLine();
const MERGE = tokenLine({ mergeScoped: true });
const closings = (result) => result.lines.filter((line) => line === PLAIN || line === MERGE);

test("the closing line is printed once, as the last line, when the answers are saved", async (t) => {
  const w = world(t, { identity: REPO });
  const saved = await w.run(["--answers", w.answer(["Q3.4", "own"])]);
  assert.equal(saved.exit, 0);
  assert.deepEqual(closings(saved), [PLAIN]);
  assert.equal(saved.lines.at(-1), PLAIN);
  assert.equal(saved.data.closing, PLAIN);
});

test("an empty selection, which still activates the repository, ends with the closing line too", async (t) => {
  const w = world(t, { identity: REPO });
  const saved = await w.run(["--answers", w.answer()]);
  assert.equal(saved.exit, 0);
  assert.equal(w.layer("repo").active, true);
  assert.deepEqual(closings(saved), [PLAIN]);
});

test("the menu, the questions, a refused answer and a preview print no closing line", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  assert.deepEqual(closings(await w.run(["--menu"])), []);
  assert.deepEqual(closings(await w.run(["--categories", "pull-requests,permissions", "--questions"])), []);
  const refused = await w.run(["--answers", w.answer(["Q3.4", "Follow my own rules"])]);
  assert.equal(refused.exit, 2);
  assert.deepEqual(closings(refused), []);
  const preview = await w.run(["--answers", w.answer(["Q5.0", "solo"])]);
  assert.equal(preview.exit, 4);
  assert.deepEqual(closings(preview), []);
  assert.equal(preview.data.closing, undefined);
});

test("applying a card ends with the closing line, and a scoped merge makes it name the merge right", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  const careful = await w.run(["--answers", w.answer(["Q5.0", "balanced"])]);
  const done = await w.run(["--apply", careful.data.preview.id]);
  assert.equal(done.exit, 0);
  assert.deepEqual(closings(done), [PLAIN]);
  assert.equal(done.lines.at(-1), PLAIN);
  const solo = await w.run(["--answers", w.answer(["Q5.0", "solo"])]);
  const scoped = await w.run(["--apply", solo.data.preview.id]);
  assert.deepEqual(closings(scoped), [MERGE]);
  assert.equal(scoped.lines.at(-1), MERGE);
  assert.equal(scoped.data.closing, MERGE);
});

test("only the merge answers of this run name the merge right, for merge and for auto-merge", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  const solo = await w.run(["--layer", "global", "--answers", w.answer(["Q5.0", "solo"])]);
  assert.deepEqual(closings(await w.run(["--apply", solo.data.preview.id])), [MERGE]);
  assert.deepEqual(closings(await w.run(["--answers", w.answer(["Q3.4", "own"])])), [PLAIN]);
  const auto = await w.run(["--answers", w.answer(["Q5.0", "own-mix"], ["Q5.4", "scoped"])]);
  assert.deepEqual(closings(await w.run(["--apply", auto.data.preview.id])), [MERGE]);
  const never = await w.run(["--answers", w.answer(["Q5.0", "own-mix"], ["Q5.3", "never"], ["Q5.4", "never"])]);
  assert.deepEqual(closings(await w.run(["--apply", never.data.preview.id])), [PLAIN]);
});

test("switching Calmer off ends without a closing line", async (t) => {
  const w = world(t, { identity: REPO });
  const off = await w.run(["--decline"]);
  assert.equal(off.exit, 0);
  assert.deepEqual(closings(off), []);
  await w.run(["--answers", w.answer()]);
  const preview = await w.run(["--decline"]);
  assert.equal(preview.exit, 4);
  const applied = await w.run(["--apply", preview.data.preview.id]);
  assert.equal(applied.exit, 0);
  assert.deepEqual(closings(applied), []);
});

test("the closing line is the last line that calmer init prints through the dispatcher", async (t) => {
  const w = world(t, { identity: REPO });
  const { exit, out } = await calmer(w, ["init", "--answers", w.answer(["Q3.4", "own"])]);
  assert.equal(exit, 0);
  assert.equal(out.trimEnd().split("\n").at(-1), PLAIN);
  const json = JSON.parse((await calmer(w, ["init", "--answers", w.answer(["Q3.5", "own"]), "--json"])).out);
  assert.equal(json.data.closing, PLAIN);
});
