import assert from "node:assert/strict";
import { test } from "node:test";
import { REPO, world } from "./lib/flow.mjs";

const typed = (question, option, text) => JSON.stringify({ answers: [{ question, option, ...(text === undefined ? {} : { text }) }] });
const queueOf = async (w) => (await w.run(["--categories", "review", "--questions"])).data.questions.find((item) => item.id === "Q4.10");
const stored = (w) => w.layer("repo")?.set["wip.review_queue"];

async function onPrOnly(t) {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  return w;
}

test("Q4.10 writes wip.review_queue through warn and none, and inherit deletes the key", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await w.run(["--answers", w.answer(["Q4.10", "warn"])])).exit, 0);
  assert.equal(stored(w), 5);
  assert.equal((await w.run(["--answers", w.answer(["Q4.10", "none"])])).exit, 0);
  assert.equal(stored(w), "off");
  await w.run(["--answers", w.answer(["Q4.10", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "wip.review_queue"), false);
});

test("Another number takes a whole number typed with the option", async (t) => {
  const w = await onPrOnly(t);
  for (const [text, value] of [["7", 7], [" 12 ", 12], ["007", 7], ["1", 1]]) {
    assert.equal((await w.run(["--answers", typed("Q4.10", "number", text)])).exit, 0, text);
    assert.equal(stored(w), value, text);
  }
});

test("a typed number that equals the Calmer default is stored as the number", async (t) => {
  const w = await onPrOnly(t);
  await w.run(["--answers", typed("Q4.10", "number", "5")]);
  assert.equal(stored(w), 5);
  assert.equal((await queueOf(w)).overridden, true);
});

test("Another number without a number, or with anything but a whole number of at least 1, is refused and writes nothing", async (t) => {
  const w = await onPrOnly(t);
  const missing = await w.run(["--answers", typed("Q4.10", "number")]);
  assert.equal(missing.exit, 2);
  assert.match(missing.lines.join("\n"), /Q4\.10: the option number needs a typed number/);
  for (const text of ["seven", "0", "-3", "2.5", "1e3", "", "  ", "9007199254740993"]) {
    const refused = await w.run(["--answers", typed("Q4.10", "number", text)]);
    assert.equal(refused.exit, 2, JSON.stringify(text));
  }
  assert.equal(w.layer("repo"), undefined);
});

test("a number typed with an option that takes none is refused", async (t) => {
  const w = await onPrOnly(t);
  for (const option of ["warn", "none", "inherit"]) {
    const refused = await w.run(["--answers", typed("Q4.10", option, "9")]);
    assert.equal(refused.exit, 2, option);
    assert.match(refused.lines.join("\n"), /not an option id/);
  }
  assert.equal(w.layer("repo"), undefined);
});

test("the question marks the option that takes a number, and no other option", async (t) => {
  const w = await onPrOnly(t);
  const options = (await queueOf(w)).options;
  assert.deepEqual(options.filter((option) => option.input !== undefined).map((option) => [option.id, option.input]), [["number", "number"]]);
});

test("the first option names what the place above holds: a number, the limit word or the default", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await queueOf(w)).options[0].text, "Use Calmer's default: Warn at 5");
  await w.run(["--layer", "org", "--answers", typed("Q4.10", "number", "7")]);
  assert.equal((await queueOf(w)).options[0].text, "Keep what acme uses: 7");
  await w.run(["--layer", "org", "--answers", w.answer(["Q4.10", "none"])]);
  assert.equal((await queueOf(w)).options[0].text, "Keep what acme uses: No limit");
  await w.run(["--layer", "org", "--answers", w.answer(["Q4.10", "warn"])]);
  assert.equal((await queueOf(w)).options[0].text, "Keep what acme uses: Warn at 5");
});

test("a stored number shows as Another number and stays the answer that applies", async (t) => {
  const w = await onPrOnly(t);
  await w.run(["--answers", typed("Q4.10", "number", "8")]);
  const after = await queueOf(w);
  assert.equal(after.overridden, true);
  assert.equal(after.options.find((option) => option.default)?.id, "warn");
  const menu = (await w.run(["--menu"])).data.categories.find((entry) => entry.id === "review");
  assert.equal(menu.overridden, true);
});

test("Q4.10 is asked with reviews off, and on a profile with a change host only", async (t) => {
  const w = await onPrOnly(t);
  assert.equal((await queueOf(w)).when, undefined);
  assert.equal((await w.run(["--answers", w.answer(["Q4.10", "warn"])])).exit, 0);
  const local = world(t, { identity: REPO });
  assert.equal((await local.run(["--answers", local.answer(["Q4.10", "warn"])])).exit, 2);
});
