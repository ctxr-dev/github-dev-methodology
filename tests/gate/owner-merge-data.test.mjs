import assert from "node:assert/strict";
import { test } from "node:test";
import { ownerMergeHits } from "../tools/gate/owner-merge.mjs";
import { put, tempDir } from "./helpers.mjs";
import { dataFilesRead, everyJudge, literalReads, trackedFiles } from "./judge-closure.mjs";
import { merge, ownerMerge, pullRequestChanging } from "./owner-merge-pr.mjs";

const DATA_FOLDERS = Object.freeze(["tests/fixtures/docs", "tests/mutation/table"]);
const DOCUMENTS_JUDGED = Object.freeze([
  "README.md",
  "AGENTS.md",
  "docs/dev/release.md",
  "docs/install/omp.md",
  ".github/ISSUE_TEMPLATE/bug.yml",
]);
const ORACLE_FILES = Object.freeze([
  "CHANGELOG.md",
  "evals/BARS.md",
  "tests/fixtures/copy/approved.md",
  "tests/fixtures/docs/limits.json",
  "tests/mutation/table/doctor.mjs",
]);
const ADDED_LATER = Object.freeze(["tests/fixtures/docs/added-later.json", "tests/mutation/table/added-later.mjs"]);

const onTheList = (patterns, path) => ownerMergeHits(patterns, [path]).length > 0;
const offTheList = (patterns, paths) => paths.filter((path) => !onTheList(patterns, path));
const underFolder = (folder, tracked) => tracked.filter((path) => path.startsWith(`${folder}/`));
const readByJudges = () => dataFilesRead(everyJudge(), trackedFiles());

for (const path of [...ORACLE_FILES, ...ADDED_LATER]) {
  test(`npm run merge refuses a pull request that changes only ${path}, which a judge loads`, async () => {
    const { code, io, merges } = await merge(pullRequestChanging(path, { existing: !ADDED_LATER.includes(path) }));
    assert.deepEqual(merges, []);
    assert.equal(code, 4);
    assert.match(io.stderr(), /touches the owner-merge list and is merged by the owner/);
    assert.ok(io.stderr().split("\n").includes(`  ${path}`));
  });
}

test("every data file that a judge names by a literal path is on the owner-merge list or is a document that the judges judge", () => {
  assert.deepEqual(offTheList(ownerMerge(), readByJudges()).filter((path) => !DOCUMENTS_JUDGED.includes(path)), []);
});

test("every file of a data folder that a judge reads is on the owner-merge list, and each folder is read by a judge", () => {
  const reads = literalReads(everyJudge());
  assert.deepEqual(DATA_FOLDERS.filter((folder) => !reads.has(folder)), []);
  for (const folder of DATA_FOLDERS) {
    assert.ok(underFolder(folder, trackedFiles()).length > 0, folder);
    assert.deepEqual(offTheList(ownerMerge(), underFolder(folder, trackedFiles())), [], folder);
  }
});

test("every document that the judges judge is still read by a judge and is not on the owner-merge list, so the exemption is not dead", () => {
  const read = readByJudges();
  assert.deepEqual(DOCUMENTS_JUDGED.filter((path) => !read.includes(path)), []);
  assert.deepEqual(DOCUMENTS_JUDGED.filter((path) => onTheList(ownerMerge(), path)), []);
});

test("the completeness check names a data file when its pattern is removed from the owner-merge list", () => {
  const read = readByJudges();
  for (const path of ["CHANGELOG.md", "evals/BARS.md", "tests/fixtures/copy/approved.md"]) {
    const without = ownerMerge().filter((pattern) => !onTheList([pattern], path));
    assert.ok(offTheList(without, read).includes(path), path);
  }
  const withoutFolder = ownerMerge().filter((pattern) => !onTheList([pattern], "tests/fixtures/docs/limits.json"));
  assert.ok(offTheList(withoutFolder, underFolder("tests/fixtures/docs", trackedFiles())).includes("tests/fixtures/docs/limits.json"));
});

test("the literal reader follows a path in a literal, a path next to the judge, a folder joined to a name and an interpolated name, and skips code and product files", () => {
  const root = tempDir("literal-reads-");
  put(root, "judge/a.mjs", 'const DIR = "data/dir";\nconst A = `${DIR}/inner.json`;\nconst B = "../root.json";\nconst C = "next.txt";\nconst D = "other/code.mjs";\nconst E = "plugins/p/data.json";\nconst F = "openspec/changes/x/spec.md";\n');
  for (const path of ["data/dir/inner.json", "root.json", "judge/next.txt", "other/code.mjs", "plugins/p/data.json", "openspec/changes/x/spec.md", "data/dir/unread.json"]) put(root, path, "x\n");
  const tracked = ["data/dir/inner.json", "root.json", "judge/next.txt", "other/code.mjs", "plugins/p/data.json", "openspec/changes/x/spec.md", "data/dir/unread.json"];
  assert.deepEqual(dataFilesRead(["judge/a.mjs"], tracked, root), ["data/dir/inner.json", "judge/next.txt", "root.json"]);
});
