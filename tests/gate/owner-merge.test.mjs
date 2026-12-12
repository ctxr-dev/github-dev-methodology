import { readdirSync, readFileSync } from "node:fs";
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

test("** and * match any character, line terminators included", () => {
  for (const name of ["evil\nname", "evil\rname", "evil\u2028name", "evil\u2029name"]) {
    assert.equal(matchesPattern(".githooks/**", `.githooks/${name}`), true, JSON.stringify(name));
    assert.equal(matchesPattern("src/*.mjs", `src/${name}.mjs`), true, JSON.stringify(name));
    const path = `tests/tools/skills/${name}.mjs`;
    assert.deepEqual(ownerMergeHits(["tests/tools/{openspec,skills}/**"], [path]), [path], JSON.stringify(name));
  }
});

test("**/ matches no folder, one folder or many", () => {
  for (const path of ["tests/x.mjs", "tests/a/x.mjs", "tests/a/b/x.mjs"]) assert.equal(matchesPattern("tests/**/x.mjs", path), true, path);
  for (const path of ["tests/ax.mjs", "tests/x.mjs.bak", "other/x.mjs"]) assert.equal(matchesPattern("tests/**/x.mjs", path), false, path);
  for (const path of ["x.mjs", "a/b/x.mjs"]) assert.equal(matchesPattern("**/x.mjs", path), true, path);
  assert.equal(matchesPattern("**/x.mjs", "ax.mjs"), false);
});

test("a list with nested or unbalanced braces is refused when it loads", () => {
  for (const pattern of ["a{b,{c,d}}e", "a{b,c", "a}b{c", "a{b}}"]) {
    const repo = makeRepo({ ownerMerge: ["package.json", pattern] });
    assert.throws(
      () => ownerMergePatterns(repo.root, repo.head()),
      (error) => error.code === 4 && error.message.includes(pattern) && /braces/.test(error.message),
      pattern,
    );
  }
  const repo = makeRepo({ ownerMerge: ["tests/tools/{openspec,skills}/**", "a/{b,c}/{d,e}"] });
  assert.deepEqual(ownerMergePatterns(repo.root, repo.head()), ["tests/tools/{openspec,skills}/**", "a/{b,c}/{d,e}"]);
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

test("every contract file that holds a lock row is on the owner-merge list of the repository", () => {
  const contracts = "plugins/calmer/skills/calmer/assets/contracts";
  const folder = new URL(`../../${contracts}/`, import.meta.url);
  const { ownerMerge } = JSON.parse(readFileSync(new URL("../../openspec/ownership/_lists.json", import.meta.url), "utf8"));
  const locked = readdirSync(folder)
    .filter((name) => name.endsWith(".json") && (JSON.parse(readFileSync(new URL(name, folder), "utf8")).rows ?? []).some((row) => row.lock === true))
    .map((name) => `${contracts}/${name}`);
  assert.ok(locked.length >= 3, `found only ${locked.join(", ")}`);
  assert.deepEqual(ownerMergeHits(ownerMerge, locked), locked);
});
