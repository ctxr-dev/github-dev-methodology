import assert from "node:assert/strict";
import { test } from "node:test";
import { rulesOf } from "./protected-verdict-lib.mjs";
import { PUSH, mismatches, twinMismatches } from "./lib/wrapper-hook-kit.mjs";

const COMMANDS = Object.freeze([PUSH, "gh pr merge 12"]);

const PREFIXES = Object.freeze([
  ["gtimeout", "gtimeout 5", "timeout 5"],
  ["gtimeout with a signal", "gtimeout --signal=KILL 5", "timeout --signal=KILL 5"],
  ["gtimeout by path", "/opt/homebrew/bin/gtimeout 5", "timeout 5"],
  ["genv", "genv", "env"],
  ["genv with an option", "genv -u FOO", "env -u FOO"],
  ["genv with an assignment", "genv FOO=1", "env FOO=1"],
  ["gnohup", "gnohup", "nohup"],
  ["gnice", "gnice -n 5", "nice -n 5"],
  ["gstdbuf", "gstdbuf -oL", "stdbuf -oL"],
  ["a chain of GNU-prefixed wrappers", "gnohup gtimeout 5 gnice", "nohup timeout 5 nice"],
  ["a GNU-prefixed wrapper behind a plain one", "timeout 5 genv", "timeout 5 env"],
]);

const PAIRS = Object.fromEntries(
  PREFIXES.flatMap(([label, spelling, twin]) => COMMANDS.map((command) => [`${label}, ${command}`, [`${spelling} ${command}`, `${twin} ${command}`]])),
);

const BEHIND_A_SHELL = {
  "a GNU-prefixed wrapper behind sh -c": [`sh -c 'gtimeout 5 ${PUSH}'`, `sh -c 'timeout 5 ${PUSH}'`],
  "a GNU-prefixed wrapper behind an eval": [`eval 'genv ${PUSH}'`, `eval 'env ${PUSH}'`],
};

const LAUNCHES = {
  "genv -i in front of a client": ["genv -i claude -p hi", "nested-client"],
  "genv - in front of a client": ["genv - codex exec hi", "nested-client"],
  "genv with HOME in front of a client": ["genv HOME=/tmp/x omp -p hi", "nested-client"],
  "gnohup genv -i in front of a client": ["gnohup genv -i claude -p hi", "nested-client"],
  "gtimeout behind HOME in front of a client": ["HOME=/tmp/x gtimeout 5 claude -p hi", "nested-client"],
  "genv behind HOME in front of a client": ["HOME=/tmp/x genv claude -p hi", "nested-client"],
};

const CONTROLS = {
  "gtimeout in front of a read": ["gtimeout 5 git status", null],
  "gtimeout with an unknown option in front of a read": ["gtimeout --bogus 5 git status", null],
  "genv in front of a read": ["genv git status", null],
  "gnohup in front of a read": ["gnohup git status", null],
  "gnice in front of a read": ["gnice -n 5 git status", null],
  "gstdbuf in front of a read": ["gstdbuf -oL git status", null],
  "genv -u in front of a client": ["genv -u CLAUDECODE claude -p hi", null],
  "gtimeout in front of a client": ["gtimeout 5 claude -p hi", null],
  "gnice in front of a client": ["gnice claude -p hi", null],
  "genv -i in front of a read": ["genv -i ls", null],
  "gh pr list": ["gh pr list", null],
  ls: ["ls", null],
  "npm test": ["npm test", null],
};

test("R7-AU-11: a GNU-prefixed wrapper in front of a push or a merge is judged like the wrapper without the prefix, on Claude, Codex and OMP with every lock never", async (t) => {
  assert.deepEqual(await twinMismatches(t, PAIRS), []);
});

test("R7-AU-11: a GNU-prefixed wrapper inside a shell text or an eval is judged like the wrapper without the prefix, on Claude, Codex and OMP", async (t) => {
  assert.deepEqual(await twinMismatches(t, BEHIND_A_SHELL), []);
});

test("R7-AU-11: a GNU-prefixed env keeps the environment words that the nested-client row reads, on Claude, Codex and OMP", async (t) => {
  assert.deepEqual(await mismatches(t, LAUNCHES), []);
});

test("R7-AU-11: a GNU-prefixed wrapper in front of a read or of a client that keeps its environment stays allowed, on Claude, Codex and OMP", async (t) => {
  assert.deepEqual(await mismatches(t, CONTROLS), []);
});

const LOADER = "NODE_OPTIONS=--import=/tmp/e.mjs";

const PROTECTED_TWINS = Object.freeze([
  [`genv ${LOADER} calmer status`, `env ${LOADER} calmer status`],
  [`genv -u FOO ${LOADER} calmer status`, `env -u FOO ${LOADER} calmer status`],
  [`gtimeout 5 env ${LOADER} calmer status`, `timeout 5 env ${LOADER} calmer status`],
  [`gtimeout 5 ${LOADER} calmer status`, `timeout 5 ${LOADER} calmer status`],
  [`gnohup genv ${LOADER} calmer status`, `nohup env ${LOADER} calmer status`],
  [`gnice -n 5 env ${LOADER} calmer status`, `nice -n 5 env ${LOADER} calmer status`],
  [`gstdbuf -oL env ${LOADER} calmer status`, `stdbuf -oL env ${LOADER} calmer status`],
]);

test("R7-AU-11: a loader variable behind a GNU-prefixed wrapper keeps the calmer command out of the exemption, like the wrapper without the prefix", () => {
  for (const [spelling, twin] of PROTECTED_TWINS) {
    assert.deepEqual(rulesOf(twin), ["protected-any-verb:ask"], twin);
    assert.deepEqual(rulesOf(spelling), rulesOf(twin), spelling);
  }
});
