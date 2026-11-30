import assert from "node:assert/strict";
import { test } from "node:test";
import { OWNER_SENTENCE, expandBraces, matchesPattern, ownerMergeHits, ownerMergePatterns } from "../tools/gate/owner-merge.mjs";
import { git, makeRepo, put } from "./helpers.mjs";

test("braces expand into one pattern per option", () => {
  assert.deepEqual(expandBraces("tests/tools/{openspec,skills}/**"), ["tests/tools/openspec/**", "tests/tools/skills/**"]);
  assert.deepEqual(expandBraces("a/{b,c}/{d,e}"), ["a/b/d", "a/b/e", "a/c/d", "a/c/e"]);
  assert.deepEqual(expandBraces("plain"), ["plain"]);
});

test("** crosses folders, * does not, and a folder pattern matches the folder itself", () => {
  assert.equal(matchesPattern(".githooks/**", ".githooks/pre-push"), true);
  assert.equal(matchesPattern(".githooks/**", ".githooks"), true);
  assert.equal(matchesPattern("core/authority/**", "core/authority/deep/er/file.mjs"), true);
  assert.equal(matchesPattern("src/*.mjs", "src/a.mjs"), true);
  assert.equal(matchesPattern("src/*.mjs", "src/a/b.mjs"), false);
  assert.equal(matchesPattern("package.json", "package.json"), true);
  assert.equal(matchesPattern("package.json", "packagexjson"), false);
  assert.equal(matchesPattern("tests/tools/gate/**", "tests/tools/gated/x.mjs"), false);
});

test("hits lists the changed paths that the list covers and nothing else", () => {
  const patterns = ["tests/tools/{openspec,skills}/**", "package.json"];
  const paths = ["tests/tools/skills/package-lock.json", "src/app.mjs", "package.json", "tests/tools/gate/x.mjs"];
  assert.deepEqual(ownerMergeHits(patterns, paths), ["tests/tools/skills/package-lock.json", "package.json"]);
  assert.deepEqual(ownerMergeHits(patterns, []), []);
});

test("the list is read from the base tip, not from the working tree", () => {
  const repo = makeRepo({ ownerMerge: ["package.json"] });
  const base = repo.head();
  put(repo.root, "openspec/ownership/_lists.json", `${JSON.stringify({ ownerMerge: [] })}\n`);
  repo.commit("narrow the list");
  assert.deepEqual(ownerMergePatterns(repo.root, base), ["package.json"]);
  assert.deepEqual(ownerMergePatterns(repo.root, repo.head()), []);
});

test("a base tip with no readable list is the owner's, exit 4", () => {
  const repo = makeRepo();
  git(repo.root, "rm", "-q", "openspec/ownership/_lists.json");
  git(repo.root, "commit", "-q", "-m", "drop the list");
  assert.throws(() => ownerMergePatterns(repo.root, repo.head()), (error) => error.code === 4 && error.message.includes(OWNER_SENTENCE));
  put(repo.root, "openspec/ownership/_lists.json", "{not json");
  repo.commit("garbage");
  assert.throws(() => ownerMergePatterns(repo.root, repo.head()), (error) => error.code === 4 && /not valid JSON/.test(error.message));
  put(repo.root, "openspec/ownership/_lists.json", "{}\n");
  repo.commit("empty");
  assert.throws(() => ownerMergePatterns(repo.root, repo.head()), (error) => error.code === 4 && /no ownerMerge list/.test(error.message));
});
