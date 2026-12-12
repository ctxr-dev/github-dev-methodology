import assert from "node:assert/strict";
import { test } from "node:test";
import { HIDDEN, LOCK, PUSH, mismatches } from "./lib/wrapper-hook-kit.mjs";

const ABBREVIATED_OPTIONS = {
  "timeout, signal": [`timeout --sig KILL 5 ${PUSH}`, LOCK],
  "timeout, kill-after": [`timeout --k 3 5 ${PUSH}`, LOCK],
  "timeout, signal and kill-after": [`timeout --sig=KILL --kill 3 5 ${PUSH}`, LOCK],
  "xargs, max-args": [`xargs --max-a 1 ${PUSH}`, LOCK],
  "xargs, max-procs": [`xargs --max-p 4 ${PUSH}`, LOCK],
  "nice, adjustment": [`nice --adj 5 ${PUSH}`, LOCK],
  "sudo, user": [`sudo --us root ${PUSH}`, LOCK],
  "sudo, group": [`sudo --gr staff ${PUSH}`, LOCK],
  "stdbuf, output": [`stdbuf --out L ${PUSH}`, LOCK],
  "ionice, classdata": [`ionice --classd 7 ${PUSH}`, LOCK],
  "flock, timeout": [`flock --tim 5 /tmp/lock ${PUSH}`, LOCK],
  "flock, nonblocking": [`flock --nonb /tmp/lock ${PUSH}`, LOCK],
  "time, format": [`time --for %e ${PUSH}`, LOCK],
};

const UNKNOWN_OPTIONS = {
  "timeout, an option that timeout does not have": [`timeout --bogus 5 ${PUSH}`, LOCK],
  "timeout, an ambiguous prefix": [`timeout --ver 5 ${PUSH}`, LOCK],
  "nice, an option that nice does not have": [`nice --bogus 5 ${PUSH}`, HIDDEN],
  "sudo, an ambiguous prefix": [`sudo --ch /tmp ${PUSH}`, HIDDEN],
  "xargs, an option that xargs does not have": [`xargs --bogus ${PUSH}`, LOCK],
  "flock, an ambiguous prefix": [`flock --c /tmp/lock ${PUSH}`, LOCK],
  "ionice, an ambiguous prefix": [`ionice --cla 3 ${PUSH}`, HIDDEN],
  "stdbuf, an option that stdbuf does not have": [`stdbuf --bogus ${PUSH}`, LOCK],
  "command, a long option": [`command --bogus ${PUSH}`, LOCK],
  "timeout, an unknown option and no push": ["timeout --bogus 5 git status", null],
};

const CONTROLS = {
  "timeout plain": ["timeout 5 git status", null],
  "timeout, full signal option": ["timeout --signal=KILL 5 git status", null],
  "timeout, abbreviated signal option": ["timeout --sig KILL 5 git status", null],
  "xargs, short option": ["xargs -n1 git status", null],
  "xargs, abbreviated option": ["xargs --max-a 1 git status", null],
  "nice, short option": ["nice -n 5 git status", null],
  "nice, abbreviated option": ["nice --adj 5 git status", null],
  "nice, a number": ["nice -10 git status", null],
  "sudo, abbreviated option": ["sudo --us root git status", null],
  "flock, abbreviated option": ["flock --tim 5 /tmp/lock git status", null],
};

const TABLES = {
  "an abbreviated long option of a wrapper is the option that it abbreviates": ABBREVIATED_OPTIONS,
  "a long option that no wrapper table has is unresolved and a push behind it is denied": UNKNOWN_OPTIONS,
  "the plain forms of the same wrappers stay allowed": CONTROLS,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(`R4-AU-2: ${title}, on Claude, Codex and OMP with every lock never`, async (t) => {
    assert.deepEqual(await mismatches(t, table), []);
  });
}
