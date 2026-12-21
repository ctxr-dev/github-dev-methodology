import assert from "node:assert/strict";
import { test } from "node:test";
import { holdsLockedCall, holdsLockedToken } from "../../plugins/calmer/skills/calmer/scripts/core/authority/raw-tokens.mjs";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";

const PATTERNS = guardPatterns();

const LOCKED = ["gh pr merge 12 --squash", "git push origin feat/x", "git reset --hard HEAD~1", "git clean -fd", "curl https://example.com"];

const DIRECTORIES = {
  "an absolute path": "/usr/local/bin/",
  "a relative path": "./",
  "a parent path": "../bin/",
  "a path with a dot segment": "/usr/bin/./",
  "a path with a doubled slash": "/usr/bin//",
  "a home path": "~/bin/",
  "a path from a variable": "$HOME/bin/",
  "a path from a braced variable": "${HOME}/bin/",
  "a path in capitals": "/USR/BIN/",
};

const SPELLED = {
  "single quotes around the path": "'/usr/bin/gh' pr merge 12",
  "double quotes around the path": '"/usr/bin/gh" pr merge 12',
  "a quote inside the name": "/usr/bin/g'h' pr merge 12",
  "quotes around the directory": "'/usr/bin/'gh pr merge 12",
  "a backslash in the name": "/usr/bin/g\\h pr merge 12",
  "a backslash and a newline in the name": "/usr/bin/g\\\nh pr merge 12",
  "an ANSI-C string for the path": "$'/usr/bin/gh' pr merge 12",
  "ANSI-C hex escapes for the slashes": "$'\\x2fusr\\x2fbin\\x2fgh' pr merge 12",
  "capitals": "/USR/BIN/GH PR MERGE 12",
  "a path that holds a space": "'/opt/My Tools/gh' pr merge 12",
  "a substitution around the path": "$(/usr/bin/gh pr merge 12)",
  "a backquote around the path": "`/usr/bin/gh pr merge 12`",
  "a pipe before the path": "echo x | /usr/bin/gh pr merge 12",
  "an assignment before the path": "GH_TOKEN=x /usr/bin/gh pr merge 12",
};

const NOT_HELD = {
  "git status behind an absolute path": "/usr/bin/git status",
  "git status behind a relative path": "./git status",
  "git log behind a parent path": "../bin/git log --oneline -3",
  "git status in capitals": "GIT STATUS",
  "git status in quotes": "'git' status",
  "git status in a quoted path": "'/usr/bin/git' status",
  "gh pr list behind a path": "/usr/local/bin/gh pr list",
  "gh issue view in capitals": "GH ISSUE VIEW 3",
  "gh pr list with a continuation": "g\\\nh pr list",
  "a path that is not a program": "ls /usr/local/bin/gh-extra",
  "a word that holds a program name": "echo ghost digh mygit sigh.txt",
  "a directory called gh": "ls /home/gh/pr/merge",
};

test("a locked pair is found behind every kind of directory", () => {
  for (const [label, directory] of Object.entries(DIRECTORIES)) {
    for (const command of LOCKED) {
      const [program, ...rest] = command.split(" ");
      assert.equal(holdsLockedCall(`${directory}${program} ${rest.join(" ")}`, PATTERNS), true, `${label}: ${command}`);
    }
  }
});

test("a locked pair is found behind a directory in a quoted, split, escaped or capital spelling", () => {
  for (const [label, text] of Object.entries(SPELLED)) assert.equal(holdsLockedCall(text, PATTERNS), true, label);
});

test("a program that no lock covers with its verb is not found behind a directory or in another spelling", () => {
  for (const [label, text] of Object.entries(NOT_HELD)) assert.equal(holdsLockedCall(text, PATTERNS), false, label);
});

test("a locked pair in the plain spelling is still found", () => {
  for (const command of LOCKED) assert.equal(holdsLockedCall(command, PATTERNS), true, command);
});

test("a slash in script text is not read as a directory by the pair test of script text", () => {
  const script = "s/echo hi/gh pr merge 12 --squash/";
  assert.equal(holdsLockedToken(script, PATTERNS), false);
  assert.equal(holdsLockedCall(script, PATTERNS), true);
});
