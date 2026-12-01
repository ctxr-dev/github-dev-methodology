import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sourceFiles } from "./lib/files.mjs";
import { findComments } from "./lib/scan-comments.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

test("no source file holds a comment", () => {
  const found = [];
  for (const path of sourceFiles(REPO_ROOT)) {
    for (const comment of findComments(readFileSync(join(REPO_ROOT, path), "utf8"))) found.push(`${path}:${comment.line} ${comment.text.slice(0, 40)}`);
  }
  assert.deepEqual(found, []);
});

test("line and block comments are found with their line numbers", () => {
  const found = findComments("const a = 1;\n// one\nconst b = 2; /* two\nthree */\nconst c = 3;\n");
  assert.deepEqual(found.map((comment) => comment.line), [2, 3]);
});

test("comment-like text inside strings, templates and regex literals is not a comment", () => {
  const source = [
    'const url = "https://example.com/a//b";', "const single = 'x /* y */ z';", "const tpl = `a // b ${1 + 1} /* c */`;",
    "const re = /ab\\/\\/[/]c/g;", "const half = total / 2 / 3;", "const nested = `${`// inner`}`;", "",
  ].join("\n");
  assert.deepEqual(findComments(source), []);
});

test("a comment inside a template expression is found", () => {
  assert.equal(findComments("const t = `a ${x /* gone */} b`;\n").length, 1);
});

test("a shebang line is not a comment", () => {
  assert.deepEqual(findComments("#!/usr/bin/env node\nconst a = 1;\n"), []);
});

test("a regex after a keyword and a division after a name are told apart", () => {
  assert.deepEqual(findComments("function f(a) {\n  return /x\\/\\/y/.test(a) ? a / 2 : a;\n}\n"), []);
  assert.equal(findComments("const q = a / b; // note\n").length, 1);
});
