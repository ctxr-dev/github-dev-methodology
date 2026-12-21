import assert from "node:assert/strict";
import { test } from "node:test";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny-git.mjs";
import { SOLO, mismatchesPerAuthority, rulesOf } from "./lib/hardening-kit.mjs";
import { assertHits, assertMisses } from "./rows-judge.mjs";

const NO_READER = [
  "export HOME=$(mktemp -d) && npm test",
  "export XDG_CONFIG_HOME=/tmp/c && make test",
  "export GIT_DIR=/x && ls",
  "declare -x HOME=/tmp/x && npm test",
  "typeset -x GIT_CONFIG_NOSYSTEM=1; echo hi",
  "export GIT_CONFIG_COUNT=1 && ./make test",
  "cd /tmp && export HOME=/tmp/x && npm test",
  "HOME=/tmp/x npm test",
];

const READ_BY_GIT_OR_CLIENT = [
  "export HOME=/tmp/x && git status",
  "export GIT_DIR=/x; ./g status",
  "export GIT_CONFIG_COUNT=1 && git -C ../x log",
  "git status && export HOME=/tmp/x",
  "export GIT_DIR=/x; bash -c 'git status'",
  "export HOME=/tmp/x && env git status",
  "export HOME=/tmp/x && gh pr view 7",
  "export GIT_DIR=/x; gh api user",
  "export XDG_CONFIG_HOME=/tmp/c && npm test && git commit -m x",
  "declare -x HOME=/tmp/x && claude -p hi",
  "export HOME=/tmp/x && codex exec hi",
  "export HOME=/tmp/x; omp -p hi",
  "export HOME=/tmp/x; sh -c 'omp -p hi'",
];

const STANDALONE = ["export HOME=/tmp/x", "export GIT_CONFIG_COUNT=1", "declare -x GIT_DIR=x", "export HOME=$(mktemp -d)", "export HOME=/tmp/x; export TZ=UTC", "export HOME=/tmp/x;"];

test("git-env-word: an exported settings word is denied when a git call or a client launch of the same call reads it", () => {
  assertHits(rows, "git-env-word", "deny", READ_BY_GIT_OR_CLIENT);
});

test("git-env-word: an exported settings word that no later program reads as git or a client stays denied when it stands alone", () => {
  assertHits(rows, "git-env-word", "deny", STANDALONE);
});

test("git-env-word: an exported settings word in front of a program that is neither git nor a client passes", () => {
  assertMisses(rows, "git-env-word", NO_READER);
});

test("git-env-word: the same calls are judged the same way at every client and every authority value", async () => {
  assert.deepEqual(await mismatchesPerAuthority([...READ_BY_GIT_OR_CLIENT.slice(0, 2), ...STANDALONE.slice(0, 3)], "deny", SOLO), []);
  for (const call of NO_READER) assert.ok(!(await rulesOf(call, SOLO)).some((entry) => entry.startsWith("git-env-word")), call);
});
