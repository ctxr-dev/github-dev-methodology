import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_BRANCH_BYTES, capBytes, finishBranch, refProblem } from "../../plugins/calmer/skills/calmer/scripts/core/naming/refname.mjs";
import { render } from "../../plugins/calmer/skills/calmer/scripts/core/naming/render.mjs";
import { ALL, ALLOWED_BRANCH, failure, realGit } from "./lib/names.mjs";

const gitAccepts = (name) => realGit("git", ["check-ref-format", "--branch", name]).status === 0;
const HOSTILE = ["a b", "a..b", "a.lock", "a/.b", "a/b.lock/c", "a//b", "/a", "a/", "a.", "a@{b", "a~b", "a^b", "a:b", "a?b", "a*b", "a[b", "a\\b", "a\tb", "a\u007fb", "a\nb"];
const FINE = ["feat/ABC-123-x", "a.b", "a-b_c", "x/y/z", "ABC-1", "a@b", "a#b", "a%b", "\u00e9", "a.lockb", "calmer/feat/x"];

test("every hostile name has a reason and git refuses it too", () => {
  for (const name of HOSTILE) {
    assert.equal(typeof refProblem(name), "string", JSON.stringify(name));
    assert.equal(gitAccepts(name), false, JSON.stringify(name));
  }
  for (const name of ["", "-x", "--help", "HEAD"]) assert.equal(typeof refProblem(name), "string", JSON.stringify(name));
});

test("names that git accepts have no reason", () => {
  for (const name of FINE) {
    assert.equal(refProblem(name), null, name);
    assert.equal(gitAccepts(name), true, name);
  }
});

test("a name that has no reason is always accepted by git", () => {
  const alphabet = ["a", "b", "Z", "0", ".", "/", "-", "_", "@", "{", "}", "~", "^", ":", "?", "*", "[", "\\", " ", "\u00e9", "lock", ".lock"];
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
  for (let round = 0; round < 250; round += 1) {
    const name = Array.from({ length: 1 + (next() % 10) }, () => alphabet[next() % alphabet.length]).join("");
    if (refProblem(name) === null) assert.equal(gitAccepts(name), true, JSON.stringify(name));
  }
});

test("the byte cap keeps whole characters and a branch never goes over it", () => {
  const capped = capBytes("\u00e9".repeat(200));
  assert.ok(Buffer.byteLength(capped) <= MAX_BRANCH_BYTES);
  assert.equal(capped, "\u00e9".repeat(122));
  assert.equal(capBytes("abc"), "abc");
  assert.equal(capBytes("a".repeat(300), 10), "a".repeat(10));
  assert.equal(render("branch", "<scope>", { scope: "a".repeat(1000) }).length, MAX_BRANCH_BYTES);
  const multiByte = render("branch", `${"\u00e9".repeat(200)}<key>`, ALL);
  assert.ok(Buffer.byteLength(multiByte) <= MAX_BRANCH_BYTES);
  assert.equal(gitAccepts(multiByte), true);
});

test("a multi-byte title far over the cap gives a short, valid, plain name", () => {
  const title = "\u00f1and\u00fa \u00fcber ".repeat(100);
  const name = render("branch", "[<type>/][<key>-]<title:max40>", { type: "feat", key: "ABC-1", title });
  assert.match(name, ALLOWED_BRANCH);
  assert.ok(Buffer.byteLength(name) <= MAX_BRANCH_BYTES);
  assert.equal(gitAccepts(name), true);
  const long = render("branch", "<title:max9999>", { title: "word ".repeat(2000) });
  assert.ok(Buffer.byteLength(long) <= MAX_BRANCH_BYTES);
  assert.match(long, ALLOWED_BRANCH);
  assert.equal(gitAccepts(long), true);
});

test("a finished branch is tidy at its ends and has no double marks", () => {
  assert.equal(finishBranch("a--b..c//d"), "a-b.c/d");
  assert.equal(finishBranch("x.lock"), "x");
  assert.equal(finishBranch("feat/"), "feat");
  assert.equal(finishBranch("_a_"), "a");
  assert.equal(finishBranch("-.a.-"), "a");
  assert.equal(finishBranch("ok/name"), "ok/name");
});

test("a pattern that makes an invalid name is an error with the reason", () => {
  for (const template of ["<type>/.<key>", "a~<key>", "a b-<key>", "<type>/<key>.lock/x", "a:<key>", "a@{<key>"]) {
    const error = failure(() => render("branch", template, ALL));
    assert.equal(error.code, "invalid-ref", template);
    assert.match(error.message, /is not valid: /);
  }
  assert.equal(render("branch", "-<key>", ALL), "ABC-123");
});
