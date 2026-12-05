import assert from "node:assert/strict";
import { test } from "node:test";
import { REPO, copy, world } from "./lib/flow.mjs";

const TEXTS = copy().menu.texts;
const ask = (w, layer, categories = "permissions") => w.run(["--layer", layer, "--categories", categories, "--questions"]);
const countOf = (result, text) => result.lines.filter((line) => line === text).length;
const noteIds = (result) => result.data.notes.map((note) => note.id);

async function chooseCard(w, layer, card) {
  const { preview } = (await w.run(["--layer", layer, "--answers", w.answer(["Q5.0", card])])).data;
  const applied = await w.run(["--apply", preview.id]);
  assert.equal(applied.exit, 0, applied.lines.join("\n"));
}

test("the defaults place shows note G1 once, right before the card question", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await ask(w, "global");
  assert.equal(countOf(result, TEXTS.G1), 1);
  assert.ok(result.lines[result.lines.indexOf(TEXTS.G1) + 1].startsWith("Q5.0 "));
  assert.deepEqual(result.data.notes, [{ id: "G1", before: "Q5.0", text: TEXTS.G1 }]);
  assert.equal(countOf(result, TEXTS.G2), 0);
});

test("the organization place shows neither note", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await ask(w, "org");
  assert.deepEqual(noteIds(result), []);
  assert.equal(countOf(result, TEXTS.G1) + countOf(result, TEXTS.G2), 0);
});

test("the project place shows note G2 once when the effective card is not Careful team", async (t) => {
  const w = world(t, { identity: REPO });
  await chooseCard(w, "global", "solo");
  const result = await ask(w, "repo");
  assert.equal(countOf(result, TEXTS.G2), 1);
  assert.ok(result.lines[result.lines.indexOf(TEXTS.G2) + 1].startsWith("Q5.0 "));
  assert.deepEqual(noteIds(result), ["G2"]);
  assert.equal(countOf(result, TEXTS.G1), 0);
});

test("the project place shows no note while the effective card is Careful team", async (t) => {
  const w = world(t, { identity: REPO });
  assert.deepEqual(noteIds(await ask(w, "repo")), []);
  await chooseCard(w, "global", "solo");
  await chooseCard(w, "repo", "careful");
  const result = await ask(w, "repo");
  assert.deepEqual(noteIds(result), []);
  assert.equal(countOf(result, TEXTS.G2), 0);
});

test("a category that does not hold the card question carries neither note", async (t) => {
  const w = world(t, { identity: REPO });
  await chooseCard(w, "global", "solo");
  for (const layer of ["global", "repo"]) {
    const result = await ask(w, layer, "pull-requests");
    assert.deepEqual(noteIds(result), []);
    assert.equal(countOf(result, TEXTS.G1) + countOf(result, TEXTS.G2), 0);
  }
});
