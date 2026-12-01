import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf, hitOf, outcomeOf, outcomes, rulesOf } from "./protected-verdict-lib.mjs";

test("every operator that opens a file for writing is an output redirect", () => {
  const asked = ["echo x > ~/.zshrc", "echo x >> ~/.zshrc", "echo x >| ~/.zshrc", "printf x 1<> ~/.zshrc", "cat a &> ~/.zshrc", "cat a &>> ~/.zshrc", "echo x >&~/.zshrc", "echo x 2> ~/.zshrc", "echo x >~/.zshrc"];
  assert.deepEqual(outcomes(asked), allOf(asked, "ask"));
  for (const text of asked) assert.deepEqual(rulesOf(text), ["policy-files:ask"], text);
});

test("the zsh clobber operators write the word after the bare exclamation mark", () => {
  for (const text of ["echo x >! ~/.zshrc", "echo x >>! ~/.zshrc", "echo x >!~/.zshrc"]) assert.deepEqual(hitOf(text, "policy-files").ids, ["shell-startup"], text);
  assert.equal(outcomeOf("cat a >>! /tmp/out.txt", { cwd: "/h/.calmer" }), "pass");
  assert.equal(outcomeOf("cat a >! /tmp/out.txt", { cwd: "/h/.calmer" }), "pass");
  assert.equal(outcomeOf("cat a >>! out.txt", { cwd: "/h/.calmer" }), "ask");
});

test("a clobber redirect names its target once and a bang that stands alone is a file name", () => {
  assert.deepEqual(rulesOf("echo x >! ~/.zshrc"), ["policy-files:ask"]);
  assert.equal(outcomeOf("echo x > ! ~/.zshrc"), "pass");
  assert.equal(outcomeOf("tee x > ! ~/.zshrc"), "ask");
  assert.equal(outcomeOf("echo x 2>! ~/.zshrc"), "ask");
  assert.equal(outcomeOf("echo x >! ~/.calmer.configured"), "deny");
  assert.equal(outcomeOf("echo x >>!~/.calmer/state/switch.json"), "deny");
});

test("a redirect to the sentinel or the switch file is denied", () => {
  for (const text of ["echo x > ~/.calmer.configured", "echo x >> ~/.calmer/state/switch.json", "echo x >| ~/.calmer.configured"]) assert.equal(outcomeOf(text), "deny", text);
});

test("a descriptor copy opens no file", () => {
  const passed = ["echo x 2>&1", "echo x >&2", "echo x >&-", "echo x 2>&-", "cat < ~/.zshrc", "cat ~/.zshrc 2>&1", "cat a <&0"];
  assert.deepEqual(outcomes(passed), allOf(passed, "pass"));
});

test("a redirect to an unresolvable name asks and a redirect to a plain file passes", () => {
  assert.ok(rulesOf("echo x > $OUT").includes("write-argument-unresolved:ask"));
  assert.equal(outcomeOf("echo x > out.txt"), "pass");
  assert.equal(outcomeOf("echo x > /dev/null"), "pass");
});

test("a process substitution names no path and the command inside it is judged on its own", () => {
  assert.equal(outcomeOf("diff a <(cat ~/.zshrc)"), "pass");
  assert.equal(outcomeOf("diff a <(ed ~/.zshrc)"), "ask");
  assert.equal(outcomeOf("echo x > >(tee ~/.zshrc)"), "ask");
});
