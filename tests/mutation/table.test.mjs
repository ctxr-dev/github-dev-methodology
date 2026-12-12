import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { editTargetProblems, fileProblems, loadTable, mutantCount, rowProblems, tableProblems } from "./lib/table.mjs";
import { MUTATION_DIR, REPO_ROOT, tmpDir, writeTree } from "./helpers.mjs";

const good = (extra = {}) => ({
  id: "m1-identity",
  mutant: "M1",
  defect: "mask returns its input unchanged",
  killedBy: [{ file: "tests/a.test.mjs", test: "masks" }],
  edits: [{ file: "src/a.mjs", find: "return x;", replace: "return y;" }],
  ...extra,
});

const asModule = (rows) => `export const rows = ${JSON.stringify(rows)};\n`;

test("a well-formed row has no problem", () => {
  assert.deepEqual(rowProblems(good()), []);
  assert.deepEqual(rowProblems(good({ killedBy: [{ file: "tests/a.test.mjs", test: "masks", timeout: true }] })), []);
});

test("every field of a row is checked and each wrong one is named", () => {
  const cases = [
    [{ id: "Bad Id" }, /id/],
    [{ id: "" }, /id/],
    [{ mutant: "m1" }, /mutant/],
    [{ mutant: "M0" }, /mutant/],
    [{ mutant: undefined }, /mutant/],
    [{ defect: "" }, /defect/],
    [{ defect: 5 }, /defect/],
    [{ killedBy: [] }, /killedBy/],
    [{ killedBy: "tests/a.test.mjs" }, /killedBy/],
    [{ killedBy: [{ file: "tests/a.test.mjs", test: "" }] }, /killedBy/],
    [{ killedBy: [{ file: "../a.test.mjs", test: "x" }] }, /killedBy/],
    [{ killedBy: [{ file: "/abs/a.test.mjs", test: "x" }] }, /killedBy/],
    [{ killedBy: [{ file: "tests/a.txt", test: "x" }] }, /killedBy/],
    [{ killedBy: [{ file: "tests/a.test.mjs", test: "x", timeout: false }] }, /killedBy/],
    [{ killedBy: [{ file: "tests/a.test.mjs", test: "x", timeout: "yes" }] }, /killedBy/],
    [{ killedBy: [{ file: "tests/a.test.mjs", test: "x", timout: true }] }, /killedBy/],
    [{ edits: [] }, /edits/],
    [{ edits: [{ file: "a.mjs", find: "", replace: "x" }] }, /edits/],
    [{ extra: true }, /unknown key "extra"/],
  ];
  for (const [change, expected] of cases) {
    const problems = rowProblems(good(change), "row");
    assert.ok(problems.length > 0, JSON.stringify(change));
    assert.match(problems.join("\n"), expected, JSON.stringify(change));
  }
  assert.ok(rowProblems(null).length > 0);
  assert.ok(rowProblems([]).length > 0);
});

test("two rows with one id are refused and the id is named", () => {
  assert.deepEqual(tableProblems([good(), good({ mutant: "M2" })]), ['the id "m1-identity" is used by two rows']);
  assert.deepEqual(tableProblems([good(), good({ id: "m1-other", edits: [{ file: "src/a.mjs", find: "return x;", replace: "return z;" }] })]), []);
});

test("two rows that make the same edits and name the same killers are one mutant counted twice, and the second is named", () => {
  const named = ['the row "m2-twin" makes the same edits and names the same killers as "m1-identity"'];
  assert.deepEqual(tableProblems([good(), good({ id: "m2-twin", mutant: "M2" })]), named);
  const reordered = good({ id: "m2-twin", mutant: "M2", edits: [{ replace: "return y;", find: "return x;", file: "src/a.mjs" }] });
  assert.deepEqual(tableProblems([good(), reordered]), named);
  const killers = [{ file: "tests/a.test.mjs", test: "masks" }, { file: "tests/b.test.mjs", test: "also" }];
  const swapped = good({ id: "m2-twin", mutant: "M2", killedBy: [...killers].reverse() });
  assert.deepEqual(tableProblems([good({ killedBy: killers }), swapped]), named);
});

test("rows with other edits, other killers or a declared timeout are different mutants", () => {
  const other = (extra) => tableProblems([good(), good({ id: "m2-other", mutant: "M2", ...extra })]);
  assert.deepEqual(other({ edits: [{ file: "src/a.mjs", find: "return x;", replace: "return z;" }] }), []);
  assert.deepEqual(other({ edits: [{ file: "src/b.mjs", find: "return x;", replace: "return y;" }] }), []);
  assert.deepEqual(other({ killedBy: [{ file: "tests/b.test.mjs", test: "masks" }] }), []);
  assert.deepEqual(other({ killedBy: [{ file: "tests/a.test.mjs", test: "masks", timeout: true }] }), []);
  assert.deepEqual(other({ killedBy: [{ file: "tests/a.test.mjs", test: "masks" }, { file: "tests/b.test.mjs", test: "also" }] }), []);
});

test("a table that holds no row is refused", () => {
  assert.deepEqual(tableProblems([]), ["the table holds no mutant, so a pass would prove nothing"]);
});

test("the count of plan mutants is the number of different ids, not of rows", () => {
  assert.equal(mutantCount([good(), good({ id: "a" }), good({ id: "b", mutant: "M7" })]), 2);
  assert.equal(mutantCount([]), 0);
});

test("the table files are loaded in name order, each row knows its family, and a file that is wrong is named", async (t) => {
  const dir = tmpDir(t);
  mkdirSync(join(dir, "nested"));
  const own = (id, mutant) => good({ id, mutant, edits: [{ file: "src/a.mjs", find: "return x;", replace: `return ${id};` }] });
  writeFileSync(join(dir, "b-family.mjs"), asModule([own("b-one", "M1")]));
  writeFileSync(join(dir, "a-family.mjs"), asModule([own("a-one", "M1"), own("a-two", "M2")]));
  writeFileSync(join(dir, "notes.txt"), "not a table");
  const { rows, problems } = await loadTable(dir);
  assert.deepEqual(problems, []);
  assert.deepEqual(rows.map((row) => [row.family, row.id]), [["a-family", "a-one"], ["a-family", "a-two"], ["b-family", "b-one"]]);

  const broken = tmpDir(t);
  writeFileSync(join(broken, "no-rows.mjs"), "export const other = [];\n");
  writeFileSync(join(broken, "throws.mjs"), 'throw new Error("load boom");\n');
  writeFileSync(join(broken, "wrong.mjs"), asModule([good({ killedBy: [] })]));
  writeFileSync(join(broken, "twin-a.mjs"), asModule([good({ id: "same" })]));
  writeFileSync(join(broken, "twin-b.mjs"), asModule([good({ id: "same" })]));
  const found = await loadTable(broken);
  assert.match(found.problems.join("\n"), /no-rows\.mjs: it must export an array named rows/);
  assert.match(found.problems.join("\n"), /throws\.mjs: .*load boom/);
  assert.match(found.problems.join("\n"), /wrong\.mjs row m1-identity: killedBy/);
  assert.match(found.problems.join("\n"), /the id "same" is used by two rows/);
});

test("a folder with no table file and a folder that is missing are refused", async (t) => {
  assert.deepEqual((await loadTable(tmpDir(t))).problems, ["the table holds no mutant, so a pass would prove nothing"]);
  assert.match((await loadTable(join(tmpDir(t), "missing"))).problems[0], /the table folder .* does not exist/);
});

test("the files that a row names must exist in the tree", (t) => {
  const dir = writeTree(tmpDir(t), { "tests/a.test.mjs": "x\n", "src/a.mjs": "y\n" });
  assert.deepEqual(fileProblems(good(), dir), []);
  assert.deepEqual(fileProblems(good({ killedBy: [{ file: "tests/gone.test.mjs", test: "masks" }] }), dir), ["tests/gone.test.mjs does not exist"]);
});

test("every table file of the repository loads, its rows are well formed, and the tests that kill them exist", async () => {
  const { rows, problems } = await loadTable(join(MUTATION_DIR, "table"));
  assert.deepEqual(problems, []);
  assert.deepEqual(rows.flatMap((row) => fileProblems(row, REPO_ROOT).map((problem) => `${row.id}: ${problem}`)), []);
});

test("a find text that is missing or repeated, a missing target and a no-op replacement are each named", (t) => {
  const dir = writeTree(tmpDir(t), { "src/a.mjs": "one\ntwo\ntwo\n" });
  const edit = (change) => good({ edits: [{ file: "src/a.mjs", find: "one", replace: "uno", ...change }] });
  assert.deepEqual(editTargetProblems(edit({}), dir), []);
  assert.deepEqual(editTargetProblems(edit({ find: "absent" }), dir), ["src/a.mjs: the find text occurs 0 times, and it must occur exactly once"]);
  assert.deepEqual(editTargetProblems(edit({ find: "two" }), dir), ["src/a.mjs: the find text occurs 2 times, and it must occur exactly once"]);
  assert.deepEqual(editTargetProblems(edit({ file: "src/gone.mjs" }), dir), ["src/gone.mjs: the file does not exist"]);
  assert.deepEqual(editTargetProblems(edit({ replace: "one" }), dir), ["src/a.mjs: the replacement equals the find text, so nothing changes"]);
});

test("the edits of one row are read in order, so a later find may use the text that an earlier edit wrote", (t) => {
  const dir = writeTree(tmpDir(t), { "src/a.mjs": "one\n" });
  const chained = good({ edits: [{ file: "src/a.mjs", find: "one", replace: "uno" }, { file: "src/a.mjs", find: "uno", replace: "eins" }] });
  assert.deepEqual(editTargetProblems(chained, dir), []);
  const stale = good({ edits: [{ file: "src/a.mjs", find: "one", replace: "uno" }, { file: "src/a.mjs", find: "one", replace: "eins" }] });
  assert.match(editTargetProblems(stale, dir)[0], /occurs 0 times/);
  const created = good({ edits: [{ file: "src/new.mjs", create: "fresh\n" }, { file: "src/new.mjs", find: "fresh", replace: "stale" }] });
  assert.deepEqual(editTargetProblems(created, dir), []);
  const removed = good({ edits: [{ file: "src/a.mjs", remove: true }, { file: "src/a.mjs", find: "one", replace: "uno" }] });
  assert.deepEqual(editTargetProblems(removed, dir), ["src/a.mjs: the file does not exist"]);
});

test("the find text of every edit of every row occurs exactly once in the tree, so no mutant is dead", async () => {
  const { rows } = await loadTable(join(MUTATION_DIR, "table"));
  assert.ok(rows.length > 0);
  assert.deepEqual(rows.flatMap((row) => editTargetProblems(row, REPO_ROOT).map((problem) => `${row.id}: ${problem}`)), []);
});
