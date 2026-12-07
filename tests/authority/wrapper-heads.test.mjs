import assert from "node:assert/strict";
import { test } from "node:test";
import { SOLO, mismatches } from "./lib/hardening-kit.mjs";
import { rulesOf } from "./protected-verdict-lib.mjs";

const NEVER_ALLOWED = ["git push --force origin feat/x", "git commit --no-verify -m x", "gh pr review 5 --approve"];
const QUIET = ["git status", "git log --oneline -3"];

const OTHER_SHELLS = ["dash", "ash", "ksh", "mksh", "fish", "csh", "tcsh"];
const SHELL_HEADS = [...OTHER_SHELLS.map((name) => `${name} -c`), "busybox sh -c", "busybox ash -c", "/bin/dash -c", "env dash -c", "sudo fish -c", "nohup ksh -c"];
const PREFIX_HEADS = [
  "setsid",
  "setsid -f",
  "stdbuf -oL",
  "stdbuf -i0 -o0 -eL",
  "stdbuf --output=L",
  "doas",
  "doas -u root",
  "flock /tmp/lock",
  "flock -n /tmp/lock",
  "flock -w 5 /tmp/lock",
  "ionice -c3",
  "ionice -c 2 -n 7",
  "taskset 1",
  "taskset -c 0,1",
  "caffeinate",
  "caffeinate -i -t 60",
  "unbuffer",
  "env setsid",
  "nohup setsid",
];
const FLOCK_TEXT = (call) => [`flock /tmp/lock -c '${call}'`, `flock -n /tmp/lock --command '${call}'`, `flock -c '${call}' /tmp/lock`, `flock --command='${call}' /tmp/lock`, `flock -w 5 -c '${call}' /tmp/lock`];

const quoted = (head, call) => `${head} '${call}'`;
const prefixed = (head, call) => `${head} ${call}`;
const across = (heads, calls, wrap) => heads.flatMap((head) => calls.map((call) => wrap(head, call)));

test("AC-15: a command behind dash, ash, ksh, mksh, fish, csh, tcsh or a busybox shell is denied like the same command behind sh -c", async () => {
  assert.deepEqual(await mismatches(across(SHELL_HEADS, NEVER_ALLOWED, quoted), "deny", SOLO), []);
});

test("AC-15: a command behind setsid, stdbuf, doas, flock, ionice, taskset, caffeinate or unbuffer is denied like the same command typed alone", async () => {
  assert.deepEqual(await mismatches(across(PREFIX_HEADS, NEVER_ALLOWED, prefixed), "deny", SOLO), []);
});

test("AC-15: a command that flock takes from -c or --command is denied, before or after the lock file, and the lock file is no part of it", async () => {
  assert.deepEqual(await mismatches(NEVER_ALLOWED.flatMap(FLOCK_TEXT), "deny", SOLO), []);
  assert.deepEqual(await mismatches(["flock -c 'git status' /tmp/lock", "flock /tmp/lock -c 'git status'"], "pass", SOLO), []);
});

test("AC-15: the same wrappers around a read-only command stay allowed", async () => {
  const wrapped = [...across(SHELL_HEADS, QUIET, quoted), ...across(PREFIX_HEADS, QUIET, prefixed)];
  assert.deepEqual(await mismatches(wrapped.filter((call) => !call.startsWith("sudo ")), "pass", SOLO), []);
});

test("AC-15: a protected path behind one of these wrappers is judged as if the wrapper were not there", () => {
  for (const head of PREFIX_HEADS) {
    for (const call of ["cat ~/.calmer.configured", "sed -i s/a/b/ ~/.calmer/config.json"]) assert.deepEqual(rulesOf(prefixed(head, call)), rulesOf(call), prefixed(head, call));
  }
});

test("AC-15: the text of a shell that is not sh, bash or zsh is read for protected paths", () => {
  for (const name of OTHER_SHELLS) {
    assert.deepEqual(rulesOf(`${name} -c 'cat ~/.calmer.configured'`), ["protected-interpreter:ask"], name);
    assert.deepEqual(rulesOf(`${name} -c 'rm -rf ~/.calmer'`), ["sentinel-home-write:deny", "protected-interpreter:ask"], name);
  }
});
