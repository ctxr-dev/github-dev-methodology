import assert from "node:assert/strict";
import { test } from "node:test";
import { ownersOfPaths, parseCodeowners } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/codeowners.mjs";
import { matchesGlob } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/glob.mjs";

test("a folder glob matches everything inside it and nothing outside", () => {
  assert.equal(matchesGlob("docs/**", "docs/a.md"), true);
  assert.equal(matchesGlob("docs/**", "docs/deep/er/a.md"), true);
  assert.equal(matchesGlob("docs/**", "src/docs/a.md"), false);
  assert.equal(matchesGlob("docs/**", "docs"), false);
  assert.equal(matchesGlob("docs/", "docs/a.md"), true);
  assert.equal(matchesGlob("docs/", "docs"), false);
});

test("a glob with no slash matches a name at any depth, and a slash anchors it", () => {
  assert.equal(matchesGlob("*.md", "README.md"), true);
  assert.equal(matchesGlob("*.md", "docs/deep/README.md"), true);
  assert.equal(matchesGlob("*.md", "README.mdx"), false);
  assert.equal(matchesGlob("/src/*.ts", "src/a.ts"), true);
  assert.equal(matchesGlob("/src/*.ts", "src/deep/a.ts"), false);
  assert.equal(matchesGlob("src/*.ts", "lib/src/a.ts"), false);
});

test("a double star spans folders in the middle of a glob, and regular expression characters stay literal", () => {
  assert.equal(matchesGlob("src/**/*.ts", "src/a.ts"), true);
  assert.equal(matchesGlob("src/**/*.ts", "src/a/b/c.ts"), true);
  assert.equal(matchesGlob("src/**/*.ts", "src/a/b/c.js"), false);
  assert.equal(matchesGlob("a+b.(c)", "a+b.(c)"), true);
  assert.equal(matchesGlob("a+b.(c)", "aab.(c)"), false);
  assert.equal(matchesGlob("file?.txt", "file1.txt"), true);
  assert.equal(matchesGlob("file?.txt", "file12.txt"), false);
});

const TEXT = [
  "# owners",
  "*       @acme/everyone",
  "/docs/  @dana   # the docs",
  "*.js    @kim @acme/web me@example.com",
  "/docs/private/",
  "",
].join("\n");

test("CODEOWNERS: the last matching rule wins and a rule with no owner clears the match", () => {
  const rules = parseCodeowners(TEXT);
  assert.deepEqual(ownersOfPaths(rules, ["README.txt"]), ["acme/everyone"]);
  assert.deepEqual(ownersOfPaths(rules, ["docs/a.md"]), ["dana"]);
  assert.deepEqual(ownersOfPaths(rules, ["docs/private/x.md"]), []);
  assert.deepEqual(ownersOfPaths(rules, ["app/main.js"]), ["kim", "acme/web"]);
});

test("CODEOWNERS: owners of several paths are joined once, and an email owner is ignored", () => {
  const rules = parseCodeowners(TEXT);
  assert.deepEqual(ownersOfPaths(rules, ["docs/a.md", "docs/b.md", "x.js"]).sort(), ["acme/web", "dana", "kim"]);
  assert.deepEqual(ownersOfPaths(parseCodeowners("*.js me@example.com"), ["a.js"]), []);
  assert.deepEqual(ownersOfPaths(parseCodeowners(""), ["a.js"]), []);
  assert.deepEqual(ownersOfPaths(parseCodeowners(null), ["a.js"]), []);
});
