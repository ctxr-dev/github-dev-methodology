import assert from "node:assert/strict";
import { test } from "node:test";
import { GIT_NOT_RUN } from "../../plugins/calmer/skills/calmer/scripts/core/init/naming-check.mjs";
import { REPO, world } from "./lib/flow.mjs";

const TITLE_WARNING = "the title has no type: part";
const answerTitle = (w, template) => w.answer(["Q3.5", "custom"], ["Q3.5.1", undefined, template]);
const warningsOf = (result) => result.lines.filter((line) => line.startsWith("warning: "));
const gitRefusing = { run: () => ({ status: 1, stdout: "", stderr: "fatal: not a valid branch name" }) };

async function mergeWorld(t) {
  const w = world(t, { identity: REPO, facts: { "merge-methods": true } });
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])]);
  return w;
}

test("a custom title without a type part warns at init when merges squash", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await w.run(["--answers", answerTitle(w, "<title>")]);
  assert.equal(result.exit, 0);
  assert.ok(warningsOf(result).some((line) => line.includes(TITLE_WARNING)), result.lines.join("\n"));
  assert.equal(w.layer("repo").set["naming.title"].template, "<title>");
});

test("init shows the four previews of a pattern it just saved", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await w.run(["--answers", answerTitle(w, "<title>")]);
  const at = result.lines.indexOf("Checked the title pattern:");
  assert.ok(at > 0, result.lines.join("\n"));
  assert.deepEqual(result.lines.slice(at + 1, at + 5).map((line) => line.split(":")[0].trim()), ["all values", "no key", "no type", "very long title"]);
  assert.equal(result.lines[at + 1], "  all values: Handle empty password at login");
});

test("a pattern that follows Calmer's own shape is previewed without a warning", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await w.run(["--answers", w.answer(["Q3.5", "calmer"])]);
  assert.ok(result.lines.includes("Checked the title pattern:"));
  assert.deepEqual(warningsOf(result), []);
});

test("a title pattern with a type part and a cap gives no warning under squash", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await w.run(["--answers", answerTitle(w, "<type>: <title:max200>")]);
  assert.equal(result.exit, 0);
  assert.deepEqual(warningsOf(result), []);
});

test("a rule of your own is not checked", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await w.run(["--answers", w.answer(["Q3.5", "own"])]);
  assert.equal(result.lines.some((line) => line.startsWith("Checked the")), false);
});

test("a change of merge style checks the custom title that is already stored", async (t) => {
  const w = await mergeWorld(t);
  const merged = await w.run(["--answers", w.answer(["Q3.2", "merge"])]);
  assert.equal(merged.exit, 0, merged.lines.join("\n"));
  const stored = await w.run(["--answers", answerTitle(w, "<title:max200>")]);
  assert.equal(stored.exit, 0, stored.lines.join("\n"));
  assert.deepEqual(warningsOf(stored), []);
  const changed = await w.run(["--answers", w.answer(["Q3.2", "squash"])]);
  assert.equal(changed.exit, 0, changed.lines.join("\n"));
  assert.ok(warningsOf(changed).some((line) => line.includes(TITLE_WARNING)), changed.lines.join("\n"));
});

test("the merge style of this run counts, not the one stored before", async (t) => {
  const w = await mergeWorld(t);
  assert.equal((await w.run(["--answers", w.answer(["Q3.2", "merge"])])).exit, 0);
  const squashed = await w.run(["--answers", w.answer(["Q3.2", "squash"], ["Q3.5", "custom"], ["Q3.5.1", undefined, "<title>"])]);
  assert.equal(squashed.exit, 0, squashed.lines.join("\n"));
  assert.ok(warningsOf(squashed).some((line) => line.includes(TITLE_WARNING)), squashed.lines.join("\n"));
  const merged = await w.run(["--answers", w.answer(["Q3.2", "merge"], ["Q3.5", "custom"], ["Q3.5.1", undefined, "<title>"])]);
  assert.equal(merged.exit, 0, merged.lines.join("\n"));
  assert.ok(!warningsOf(merged).some((line) => line.includes(TITLE_WARNING)), merged.lines.join("\n"));
});

test("a branch pattern that git refuses is reported as a problem and still saved", async (t) => {
  const w = world(t, { identity: REPO });
  const result = await w.run(["--answers", w.answer(["Q3.4", "custom"], ["Q3.4.1", undefined, "feat/<title>"])], { exec: gitRefusing });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.ok(result.lines.some((line) => line.startsWith("problem: ") && line.includes("git does not accept the name")), result.lines.join("\n"));
  assert.equal(w.layer("repo").set["naming.branch"].template, "feat/<title>");
});

test("when git cannot run, the answer is saved and the line says the branch names were not checked", async (t) => {
  const w = world(t, { identity: REPO });
  const exec = { run: () => { throw new Error("no record of git"); } };
  const result = await w.run(["--answers", w.answer(["Q3.4", "custom"], ["Q3.4.1", undefined, "feat/<title>"])], { exec });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.ok(result.lines.includes(GIT_NOT_RUN));
  assert.equal(w.layer("repo").set["naming.branch"].template, "feat/<title>");
});
