import assert from "node:assert/strict";
import { test } from "node:test";
import { TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny-calmer.mjs";
import { assertFrame, assertHits, assertMisses, hitBy, judge } from "./rows-judge.mjs";

test("calmer-word: a Calmer variable in front of any verb is denied", () => {
  assertHits(rows, "calmer-word", "deny", [
    "CALMER_HOME=/tmp/x node /s/scripts/calmer.mjs contribute send --apply 7",
    "env CALMER_GUARD=off ls",
    "CALMER_SECRETS=off git status",
    "CALMER_GUARD=off ls",
    "FOO=1 CALMER_GUARD=off make test",
    "CALMER_HOME=/x env ls",
    "sudo env CALMER_HOME=/x ls",
    "sh -c 'CALMER_GUARD=off ls'",
    "CALMER_GUARD=off claude -p x",
    "CALMER_HOME=/tmp/h omp -p x",
    "export CALMER_GUARD=off",
    "declare -x CALMER_HOME=/x",
    "typeset -x CALMER_SECRETS=off",
  ]);
});

test("calmer-word: other spellings are a stated limit and near misses pass", () => {
  assertMisses(rows, "calmer-word", [
    "calmer config guard off",
    "set -a",
    "set -a; CALMER_GUARD=off; ls",
    "CALMER_GUARD=off",
    "CALMER_GUARD=off; ls",
    "read CALMER_GUARD",
    "printf -v CALMER_GUARD off",
    "echo CALMER_GUARD=off",
    "export TZ=UTC",
    "CALMER_GUARDX=1 ls",
    "calmer_guard=off ls",
    "CALMER_DEBUG=1 ls",
    "unset CALMER_GUARD",
  ]);
});

test("secrets-allow: every spelling of the allow command is denied", () => {
  assertHits(rows, "secrets-allow", "deny", [
    "calmer secrets allow 7f3a",
    "node /x/scripts/calmer.mjs secrets allow 7f3a",
    "sh -c 'calmer secrets allow 7f3a'",
    "env FOO=1 calmer secrets allow 7f3a",
    "calmer --json secrets allow 7f3a",
  ]);
  assertMisses(rows, "secrets-allow", ["calmer secrets scan", "calmer secrets scan 7f3a", "cat ~/.calmer/secrets-allow.json", "echo calmer secrets allow", "echo secrets allow x", "./c secrets allow 7f3a", "calmer secrets", "calmer secrets off"]);
});

test("secrets-allow: the reason names the allowlist command with a slot and no part of the call", () => {
  const hit = hitBy(rows, "secrets-allow", "calmer secrets allow markerid7f3a");
  assertFrame(hit, TERMINAL_LINE, ["markerid7f3a"]);
  assert.ok(hit.reason.includes("calmer secrets allow <id>"), hit.reason);
});

test("deny-canary: calmer probe is denied as designed, and only the bare form is marked bare", () => {
  const bare = hitBy(rows, "deny-canary", "calmer probe");
  assert.equal(bare.decision, "deny");
  assert.equal(bare.bare, true);
  assert.equal(hitBy(rows, "deny-canary", "node /x/scripts/calmer.mjs probe").bare, true);
  for (const text of ["calmer probe && ls", "calmer probe; ls", "sh -c 'calmer probe'", "FOO=1 calmer probe", "calmer probe > /tmp/x", "calmer probe --json"]) {
    const hit = hitBy(rows, "deny-canary", text);
    assert.equal(hit.decision, "deny", text);
    assert.equal(hit.bare, false, text);
  }
});

test("deny-canary: other words that look like the probe pass", () => {
  assertMisses(rows, "deny-canary", ["echo calmer probe; ls", "make probe", "calmer probes", "calmer status", "git probe", "echo probe"]);
});

test("deny-canary: the reason says that the denial is designed", () => {
  const hit = hitBy(rows, "deny-canary", "calmer probe");
  assertFrame(hit, TERMINAL_LINE);
  assert.match(hit.reason, /as designed/);
});

test("the Calmer rows deny and never ask, and every row id is unique", () => {
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  for (const text of ["CALMER_GUARD=off ls", "calmer secrets allow 1", "calmer probe", "CALMER_HOME=/x calmer secrets allow 1"]) {
    const hits = judge(rows, text);
    assert.ok(hits.length > 0, text);
    for (const hit of hits) assert.equal(hit.decision, "deny", text);
  }
});
