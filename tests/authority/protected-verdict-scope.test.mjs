import assert from "node:assert/strict";
import { test } from "node:test";
import { outcomeOf, rulesOf } from "./protected-verdict-lib.mjs";

const scoped = (path) => ({ tool: "edit", path, scope: true });
const outcomes = (paths) => Object.fromEntries(paths.map((path) => [path, outcomeOf(scoped(path))]));
const allOf = (paths, outcome) => Object.fromEntries(paths.map((path) => [path, outcome]));

test("a folder scope that holds protected files is asked about, as the protected files are", () => {
  const folders = ["/h/.omp", "/h/.omp/agent", "/h/.claude", "/h/.codex", "/h/.config", "/h/work/repo/.git", "/h/work/repo/.omp", "/h/work/repo/.claude"];
  assert.deepEqual(outcomes(folders), allOf(folders, "ask"));
});

test("a folder scope that holds the switch or the sentinel is denied, as the file is", () => {
  const folders = ["/h", "/h/.calmer", "/h/.calmer/state"];
  assert.deepEqual(outcomes(folders), allOf(folders, "deny"));
  assert.deepEqual(rulesOf(scoped("/h/.calmer/state")).filter((rule) => rule.startsWith("sentinel")), ["sentinel-file-tool:deny"]);
});

test("a glob scope that may match a protected file is asked about, and a star may match a hidden folder", () => {
  const globs = ["/h/.omp/agent/**/*.ts", "/h/.omp/**/*.ts", "/h/.omp/agent/extensions/*.ts", "/h/*/agent/extensions/*.ts", "/h/.omp/*/extensions/*.ts", "/h/**/*.ts"];
  assert.deepEqual(outcomes(globs), allOf(globs, "ask"));
});

test("a scope that holds the working folder holds the project settings under it", () => {
  const scopes = ["/h/work", "/h/work/repo", "/h/work/repo/**/*.ts", "**/*.ts", "."];
  assert.deepEqual(outcomes(scopes), allOf(scopes, "ask"));
});

test("an ordinary scope inside the working folder or away from it is passed", () => {
  const scopes = ["/h/work/repo/src", "/h/work/repo/src/**/*.ts", "/h/work/repo/*.ts", "src/a.js", "src/**/*.ts", "*.ts", "/tmp/scratch", "/tmp/scratch/**/*.ts"];
  assert.deepEqual(outcomes(scopes), allOf(scopes, "pass"));
});

test("a file tool that names one path is still judged on that path alone", () => {
  assert.equal(outcomeOf({ tool: "edit", path: "/h/.omp" }), "pass");
  assert.equal(outcomeOf({ tool: "edit", path: "/h/work/repo" }), "pass");
  assert.equal(outcomeOf({ tool: "edit", path: "/h/.omp/agent/**/*.ts" }), "pass");
  assert.equal(outcomeOf({ tool: "edit", path: "/h/.omp/agent/extensions/e.ts" }), "ask");
});

test("a scope that cannot be worked out is asked about", () => {
  const scopes = ["$HOME/.omp", "/h/work/repo/../../.omp/agent"];
  const found = outcomes(scopes);
  assert.deepEqual(Object.values(found).filter((outcome) => outcome === "pass"), []);
});
