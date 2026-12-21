import assert from "node:assert/strict";
import { test } from "node:test";
import { holdsHiddenWord, holdsLockedProgram, holdsLockedToken, pairRegex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/raw-tokens.mjs";
import { foldName } from "../../plugins/calmer/skills/calmer/scripts/core/authority/words.mjs";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";

const PATTERNS = guardPatterns();
const MERGE = " pr merge 12";

const NAMES = {
  plain: "gh",
  capitals: "GH",
  "mixed case": "Gh",
  "a continuation inside the name": "g\\\nh",
  "two continuations": "g\\\n\\\nh",
  "a quote before a continuation": "'g'\\\nh",
  "double quotes around a continuation": '"g\\\nh"',
  "an ANSI-C string in capitals": "$'\\x47H'",
};

const FOLDED_LETTERS = {
  "\u00DF": "ss",
  "\u1E9E": "ss",
  "\u017F": "s",
  "\u212A": "k",
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};

const ALIASED_NAMES = {
  "a long s in rsync": "r\u017Fync -a x h:y",
  "a long s in scp": "\u017Fcp a h:b",
  "a sharp s in ssh": "\u00DFh h id",
  "a capital sharp s in ssh": "\u1E9Eh h id",
  "a sharp s in openssl": "open\u00DFl s_client",
  "a Kelvin sign in docker": "doc\u212Aer push example/image",
};

const PATHS = {
  "an absolute path in capitals": "/usr/bin/GH",
  "a relative path in capitals": "./GH",
  "a parent path": "../bin/gh",
  "a quoted path with a space": "'/opt/My Tools/gh'",
};

test("a locked program name is found in every spelling that a shell runs as that program", () => {
  for (const [label, name] of Object.entries(NAMES)) {
    assert.equal(holdsLockedProgram(`${name}${MERGE}`, PATTERNS), true, label);
    assert.equal(holdsHiddenWord(`${name}${MERGE}`, PATTERNS), true, label);
    assert.equal(holdsLockedToken(`${name}${MERGE}`, PATTERNS), true, label);
  }
});

test("a locked program name is found behind an absolute or a relative path", () => {
  for (const [label, name] of Object.entries(PATHS)) {
    assert.equal(holdsLockedProgram(`${name}${MERGE}`, PATTERNS), true, label);
    assert.equal(holdsHiddenWord(`${name}${MERGE}`, PATTERNS), true, label);
  }
});

test("a locked program name is found when a letter of it is spelled with a character that a case-folding file system runs as that letter", () => {
  for (const [label, text] of Object.entries(ALIASED_NAMES)) {
    assert.equal(holdsLockedProgram(text, PATTERNS), true, label);
    assert.equal(holdsHiddenWord(text, PATTERNS), true, label);
    assert.equal(holdsLockedToken(text, PATTERNS), true, label);
  }
});

test("a backslash and a newline after a hash are not a continuation, so the next line is still a command", () => {
  assert.equal(holdsLockedProgram(`'echo hi # x\\\ngh${MERGE}'`, PATTERNS), true);
});

test("an escaped backslash before a newline does not join the lines around it", () => {
  assert.equal(holdsLockedProgram(`"echo a\\\\\ng\\\nh${MERGE}"`, PATTERNS), true);
});

test("a text with no locked program name is not held", () => {
  for (const text of ["ls -la", "echo hello", "ghost pr merge 12", "high pr merge 12", "FOO=1 ls", "echo a\\\nb"]) {
    assert.equal(holdsLockedProgram(text, PATTERNS), false, text);
    assert.equal(holdsHiddenWord(text, PATTERNS), false, text);
  }
});

test("a locked pair row is matched in any letter case", () => {
  assert.equal(pairRegex(["gh", "pr", "merge"]).test("GH PR MERGE 1"), true);
});

test("a GraphQL mutation name is found in the raw text of a held call", () => {
  assert.equal(holdsLockedProgram("mutation { mergePullRequest(input: {}) }", PATTERNS), true);
  assert.equal(holdsHiddenWord("mutation { addComment(input: {}) }", PATTERNS), true);
  assert.equal(holdsHiddenWord("mutation { somethingElse(input: {}) }", PATTERNS), false);
});

test("every character that a case-folding file system runs as ASCII letters is folded to those letters", () => {
  for (const [character, letters] of Object.entries(FOLDED_LETTERS)) {
    assert.equal(foldName(character), letters, character.codePointAt(0).toString(16));
  }
  assert.equal(foldName("GiT"), "git");
});
