import assert from "node:assert/strict";
import { test } from "node:test";
import { mismatches, twinMismatches } from "./lib/wrapper-hook-kit.mjs";

const HELD = "unreadable-call";
const ENV9 = "env ".repeat(9);
const ENV8 = "env ".repeat(8);
const MERGE = "pr merge 12 --squash";
const nested = (levels, inner) => (levels === 0 ? inner : `echo "$(${nested(levels - 1, inner)})"`);

const PAST_THE_ENV_LIMIT = {
  "a name split by a backslash and a newline": [`${ENV9}g\\\nh ${MERGE}`, HELD],
  "a git name split by a backslash and a newline": [`${ENV9}gi\\\nt reset --hard`, HELD],
  "a name split inside double quotes": [`${ENV9}"g\\\nh" ${MERGE}`, HELD],
  "a name split after a quoted letter": [`${ENV9}'g'\\\nh ${MERGE}`, HELD],
  "a name split twice": [`${ENV9}g\\\n\\\nh ${MERGE}`, HELD],
  "gh in capitals": [`${ENV9}GH ${MERGE}`, HELD],
  "gh in mixed case": [`${ENV9}Gh pr close 12`, HELD],
  "git branch -D in capitals": [`${ENV9}GIT branch -D feat/x`, HELD],
  "git reset in capitals": [`${ENV9}GIT reset --hard`, HELD],
  "an absolute path in capitals": [`${ENV9}/usr/bin/GH ${MERGE}`, HELD],
  "a relative path in capitals": [`${ENV9}./GH ${MERGE}`, HELD],
  "a send program in capitals": [`${ENV9}RSYNC -a x h:y`, HELD],
  "an escaped backslash before a newline does not join the next line": [`${ENV9}"echo a\\\\\ngh ${MERGE}"`, HELD],
  "an escaped backslash and a newline, then a name split by a continuation": [`${ENV9}"echo a\\\\\ng\\\nh ${MERGE}"`, HELD],
  "plain gh, the control": [`${ENV9}gh ${MERGE}`, HELD],
  "a call that no lock covers, the control": [`${ENV9}ls -la`, null],
  "a text that no lock covers, the control": [`${ENV9}echo hello`, null],
};

const ONE_LEVEL_INSIDE_THE_LIMIT = {
  "a name split by a backslash and a newline is read and denied": [`${ENV8}g\\\nh ${MERGE}`, "one-simple-command"],
  "gh in capitals is read and denied": [`${ENV8}GH ${MERGE}`, "lock-merge"],
};

const SUBSTITUTIONS = {
  "nine levels, a name split by a backslash and a newline": [nested(9, `g\\\nh ${MERGE}`), HELD],
  "nine levels, gh in capitals": [nested(9, `GH ${MERGE}`), HELD],
  "nine levels, an absolute path in capitals": [nested(9, `/usr/bin/GH ${MERGE}`), HELD],
  "nine levels, plain gh, the control": [nested(9, `gh ${MERGE}`), HELD],
  "nine levels, a call that no lock covers, the control": [nested(9, "ls -la"), null],
  "eight levels, a name split by a backslash and a newline is read and denied": [nested(8, `g\\\nh ${MERGE}`), "one-simple-command"],
};

const FILE_SYSTEM_FOLDS = {
  "rsync with a long s": ["r\u017Fync -a x h:y", "rsync -a x h:y"],
  "scp with a long s": ["\u017Fcp a h:b", "scp a h:b"],
  "docker with a Kelvin sign": ["doc\u212Aer push example/image", "docker push example/image"],
  "rsync with a long s past the env limit": [`${ENV9}r\u017Fync -a x h:y`, `${ENV9}rsync -a x h:y`],
  "ssh with a sharp s past the env limit": [`${ENV9}\u00DFh h id`, `${ENV9}ssh h id`],
  "ssh with a capital sharp s past the env limit": [`${ENV9}\u1E9Eh h id`, `${ENV9}ssh h id`],
};

test("R6-AU-1: a call past the env limit is held when it holds a locked program spelled with a continuation, a capital or a path, on Claude, Codex and OMP", async (t) => {
  assert.deepEqual(await mismatches(t, PAST_THE_ENV_LIMIT), []);
});

test("R6-AU-1: the same spellings one level inside the limit are still read and denied", async (t) => {
  assert.deepEqual(await mismatches(t, ONE_LEVEL_INSIDE_THE_LIMIT), []);
});

test("R6-AU-2: a call nested nine levels in command substitutions is held when it holds a locked program spelled with a continuation or a capital", async (t) => {
  assert.deepEqual(await mismatches(t, SUBSTITUTIONS), []);
});

test("a letter that a case-folding file system runs as ASCII letters is read as those letters in a program name", async (t) => {
  assert.deepEqual(await twinMismatches(t, FILE_SYSTEM_FOLDS), []);
});
