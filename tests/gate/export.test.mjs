import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { exportCommit, exportDifferences } from "../tools/gate/export.mjs";
import { git, makeRepo, put } from "./helpers.mjs";

test("the export holds exactly the committed files and drops ignored and untracked ones", () => {
  const repo = makeRepo({ extra: { ".gitignore": "ignored.txt\n" } });
  put(repo.root, "ignored.txt", "never committed\n");
  put(repo.root, "untracked.txt", "never committed\n");
  const { dir, cleanup } = exportCommit({ cwd: repo.root, commit: repo.head() });
  try {
    assert.equal(readFileSync(join(dir, "src", "app.mjs"), "utf8"), "export const answer = 42;\n");
    assert.equal(existsSync(join(dir, "ignored.txt")), false);
    assert.equal(existsSync(join(dir, "untracked.txt")), false);
    assert.deepEqual(exportDifferences(repo.root, repo.head(), dir), []);
  } finally {
    cleanup();
  }
  assert.equal(existsSync(dir), false);
});

test("the executable bit survives the export", () => {
  const repo = makeRepo();
  const { dir, cleanup } = exportCommit({ cwd: repo.root, commit: repo.head() });
  try {
    assert.ok(statSync(join(dir, ".githooks", "pre-push")).mode & 0o100);
  } finally {
    cleanup();
  }
});

test("a file that export-ignore drops fails the blob-id comparison", () => {
  const repo = makeRepo({ extra: { ".gitattributes": "secret.txt export-ignore\n", "secret.txt": "kept in git\n" } });
  assert.throws(
    () => exportCommit({ cwd: repo.root, commit: repo.head() }),
    /does not match git ls-tree[\s\S]*missing from the export: secret\.txt/,
  );
});

test("export-subst that rewrites a file fails the blob-id comparison", () => {
  const repo = makeRepo({ extra: { ".gitattributes": "stamp.txt export-subst\n", "stamp.txt": "$Format:%H$\n" } });
  assert.throws(
    () => exportCommit({ cwd: repo.root, commit: repo.head() }),
    /differs from the tree: stamp\.txt/,
  );
});

test("a failed export leaves no temporary folder behind", () => {
  const repo = makeRepo({ extra: { ".gitattributes": "secret.txt export-ignore\n", "secret.txt": "x\n" } });
  const parent = join(repo.base, "tmp");
  put(parent, ".keep", "");
  assert.throws(() => exportCommit({ cwd: repo.root, commit: repo.head(), parent }));
  assert.deepEqual(readdirSync(parent).sort(), [".keep"]);
});

test("a symlink is compared by its target text", () => {
  const repo = makeRepo();
  symlinkSync("app.mjs", join(repo.root, "src", "link.mjs"));
  repo.commit("link");
  const { dir, cleanup } = exportCommit({ cwd: repo.root, commit: repo.head() });
  try {
    assert.deepEqual(exportDifferences(repo.root, repo.head(), dir), []);
    writeFileSync(join(dir, "src", "app.mjs"), "tampered\n");
    assert.deepEqual(exportDifferences(repo.root, repo.head(), dir), ["differs from the tree: src/app.mjs"]);
  } finally {
    cleanup();
  }
});

test("a gitlink entry is refused instead of compared", () => {
  const repo = makeRepo();
  git(repo.root, "update-index", "--add", "--cacheinfo", `160000,${repo.head()},vendor/sub`);
  git(repo.root, "commit", "-q", "-m", "gitlink");
  assert.throws(() => exportCommit({ cwd: repo.root, commit: repo.head() }), /cannot be exported and compared: vendor\/sub/);
});
