import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CLASSES, classifyFailure } from "../../plugins/calmer/skills/calmer/scripts/core/drift/classify.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";

const { signatures } = JSON.parse(readFileSync(join(SKILL_DIR, "assets/contracts/signatures.json"), "utf8"));
const classify = (surface, evidence) => classifyFailure(signatures, surface, evidence);

test("there are 15 verified error texts and each has a known class", () => {
  assert.equal(signatures.length, 15);
  for (const entry of signatures) assert.ok(CLASSES.includes(entry.class), JSON.stringify(entry));
});

test("texts recorded from the real tools are a changed surface", () => {
  const cases = [
    ["gh", { stderr: "unknown flag: --nope" }],
    ["gh", { stderr: 'unknown command "nopecmd" for "gh"' }],
    ["gh", { stderr: "accepts at most 1 arg(s), received 3" }],
    ["git", { stderr: "error: unknown option `nope'" }],
    ["git", { stderr: "git: 'nopecmd' is not a git command. See 'git --help'." }],
    ["claude", { stderr: "error: unknown option '--nope'" }],
    ["codex", { stderr: "error: unrecognized subcommand 'nope'" }],
    ["omp", { stderr: "Error: unknown flag: --nope" }],
    ["omp", { stderr: 'Error: Expected action to be one of: install, uninstall, list; got "nope"' }],
    ["codex", { stderr: "error: unexpected argument '--nope' found" }],
    ["github", { code: "argumentLiteralsIncompatible", message: "Argument 'capabilities'..." }],
    ["github", { code: "undefinedField" }],
    ["github", { code: "variableMismatch" }],
    ["github", { message: "Projects (classic) is being deprecated in favor of the new Projects experience" }],
    ["github", { status: 410 }],
    ["github", { status: 400, message: 'The version you specified "2099-01-01", is not a supported version.' }],
  ];
  for (const [surface, evidence] of cases) assert.equal(classify(surface, evidence), "surface-changed", JSON.stringify(evidence));
});

test("auth, network, rate-limit and user mistakes are not a change", () => {
  assert.equal(classify("gh", { stderr: "HTTP 401: Bad credentials" }), "auth");
  assert.equal(classify("gh", { stderr: "To get started with GitHub CLI, please run:  gh auth login" }), "auth");
  assert.equal(classify("github", { message: "getaddrinfo ENOTFOUND api.github.com" }), "network");
  assert.equal(classify("github", { status: 403, message: "You have exceeded a secondary rate limit" }), "rate-limit");
  assert.equal(classify("git", { stderr: "fatal: not a git repository (or any of the parent directories): .git" }), "user");
});

test("a network text wins over the words of a changed command, for every tool", () => {
  assert.equal(classify("gh", { stderr: "unknown command: Could not resolve host: api.github.com" }), "network");
});

test("the error text of one tool is only recognised for that tool", () => {
  assert.equal(classify("git", { stderr: "unknown flag: --nope" }), "unknown");
  assert.equal(classify("gh", { stderr: "error: unknown option `nope'" }), "unknown");
  assert.equal(classify("codex", { stderr: "unknown flag: --x" }), "unknown");
});

test("anything unrecognised stays unknown and is not guessed", () => {
  assert.equal(classify("gh", { stderr: "something odd happened" }), "unknown");
  assert.equal(classify("github", { status: 404, message: "Not Found" }), "unknown");
  assert.equal(classify("gh", {}), "unknown");
  assert.equal(classify("nothing", { stderr: "unknown flag" }), "unknown");
});

test("a status or a code must match as well as the text", () => {
  assert.equal(classify("github", { status: 400, message: "bad request" }), "unknown");
  assert.equal(classify("github", { status: 411 }), "unknown");
  assert.equal(classify("github", { code: "otherCode" }), "unknown");
});
