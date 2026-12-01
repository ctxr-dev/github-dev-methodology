import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyEdits, editProblems } from "./lib/edits.mjs";
import { readText, tmpDir, writeTree } from "./helpers.mjs";

const tree = (t) => writeTree(tmpDir(t), { "src/guard.mjs": "export const limit = 10;\nexport const name = 'guard';\n", "keep.txt": "keep\n" });

test("a replacement writes the new text and reports the file it touched", (t) => {
  const dir = tree(t);
  const done = applyEdits(dir, [{ file: "src/guard.mjs", find: "limit = 10", replace: "limit = 11" }]);
  assert.deepEqual(done, { problems: [], touched: ["src/guard.mjs"] });
  assert.equal(readText(dir, "src/guard.mjs"), "export const limit = 11;\nexport const name = 'guard';\n");
  assert.equal(readText(dir, "keep.txt"), "keep\n");
});

test("a replacement text is written as it is, whatever characters it holds", (t) => {
  const dir = tree(t);
  applyEdits(dir, [{ file: "src/guard.mjs", find: "limit = 10", replace: "limit = '$&' + \"$1\" + '$$'" }]);
  assert.equal(readText(dir, "src/guard.mjs").split("\n")[0], "export const limit = '$&' + \"$1\" + '$$';");
});

test("a find text that is absent, repeated or equal to its replacement is refused and nothing is written", (t) => {
  const dir = tree(t);
  const before = readText(dir, "src/guard.mjs");
  const missing = applyEdits(dir, [{ file: "src/guard.mjs", find: "limit = 99", replace: "limit = 1" }]);
  assert.deepEqual(missing.problems, ["src/guard.mjs: the find text occurs 0 times, and it must occur exactly once"]);
  const twice = applyEdits(dir, [{ file: "src/guard.mjs", find: "export const", replace: "const" }]);
  assert.deepEqual(twice.problems, ["src/guard.mjs: the find text occurs 2 times, and it must occur exactly once"]);
  const same = applyEdits(dir, [{ file: "src/guard.mjs", find: "limit = 10", replace: "limit = 10" }]);
  assert.deepEqual(same.problems, ["src/guard.mjs: the replacement equals the find text, so nothing changes"]);
  assert.equal(readText(dir, "src/guard.mjs"), before);
});

test("a file can be created once and removed once", (t) => {
  const dir = tree(t);
  assert.deepEqual(applyEdits(dir, [{ file: "src/new/extra.mjs", create: "export {};\n" }]), { problems: [], touched: ["src/new/extra.mjs"] });
  assert.equal(readText(dir, "src/new/extra.mjs"), "export {};\n");
  assert.deepEqual(applyEdits(dir, [{ file: "src/new/extra.mjs", create: "again" }]).problems, ["src/new/extra.mjs: the file exists already, so it cannot be created"]);
  assert.deepEqual(applyEdits(dir, [{ file: "keep.txt", remove: true }]), { problems: [], touched: ["keep.txt"] });
  assert.equal(existsSync(join(dir, "keep.txt")), false);
  assert.deepEqual(applyEdits(dir, [{ file: "keep.txt", remove: true }]).problems, ["keep.txt: the file does not exist, so it cannot be removed"]);
});

test("a replacement in a file that is missing is refused", (t) => {
  assert.deepEqual(applyEdits(tree(t), [{ file: "src/none.mjs", find: "a", replace: "b" }]).problems, ["src/none.mjs: the file does not exist"]);
});

test("a path that leaves the tree or is absolute is refused", (t) => {
  const dir = tree(t);
  for (const file of ["../outside.txt", "src/../../outside.txt", "/etc/hosts", ""]) {
    const done = applyEdits(dir, [{ file, create: "x" }]);
    assert.equal(done.problems.length, 1, JSON.stringify(file));
    assert.match(done.problems[0], /must stay inside the tree|names no file/);
  }
});

test("the edits run in order and stop at the first problem", (t) => {
  const dir = tree(t);
  const done = applyEdits(dir, [
    { file: "src/guard.mjs", find: "limit = 10", replace: "limit = 20" },
    { file: "src/guard.mjs", find: "limit = 10", replace: "limit = 30" },
    { file: "keep.txt", remove: true },
  ]);
  assert.equal(done.problems.length, 1);
  assert.equal(readText(dir, "src/guard.mjs").includes("limit = 20"), true);
  assert.equal(existsSync(join(dir, "keep.txt")), true);
});

test("the shape of an edit is checked before any file is read", () => {
  assert.deepEqual(editProblems({ file: "a.mjs", find: "x", replace: "y" }), []);
  assert.deepEqual(editProblems({ file: "a.mjs", create: "" }), []);
  assert.deepEqual(editProblems({ file: "a.mjs", remove: true }), []);
  for (const bad of [null, "text", {}, { file: "a.mjs" }, { find: "x", replace: "y" }, { file: "a.mjs", find: "", replace: "y" }, { file: "a.mjs", find: "x" }, { file: "a.mjs", find: "x", replace: "y", create: "z" }, { file: "a.mjs", remove: false }, { file: "a.mjs", remove: true, create: "z" }]) {
    assert.equal(editProblems(bad).length, 1, JSON.stringify(bad));
  }
});
