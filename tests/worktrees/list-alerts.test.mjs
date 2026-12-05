import assert from "node:assert/strict";
import { test } from "node:test";
import { run as runWork } from "../../plugins/calmer/skills/calmer/scripts/commands/work.mjs";
import { listAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
import { makeEnv, SESSION_A } from "./lib/env.mjs";

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const NONE = Object.freeze({});

async function heldKey(t, extra = NONE) {
  const env = makeEnv(t);
  const ctx = { output, ...env.runtime(SESSION_A, { config: (key) => ({ "worktrees.copy_list": [] })[key], ...extra }) };
  const worked = await runWork(["7", "--branch", "fix/7-it"], ctx);
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  return env;
}

const alertsOf = async (env, extra) => (await listAll(env.kit(SESSION_A, extra))).alerts;

test("a held lease whose pull request is merged or closed raises an alert", async (t) => {
  const env = await heldKey(t);
  for (const state of ["merged", "closed"]) {
    const alerts = await alertsOf(env, { evidence: { pullFor: async () => ({ state, number: 12 }) } });
    assert.deepEqual(alerts, [`7: its pull request #12 is ${state} but the lease is still held`]);
  }
});

test("an open or enqueued pull request raises no alert", async (t) => {
  const env = await heldKey(t);
  for (const state of ["open", "enqueued"]) {
    assert.deepEqual(await alertsOf(env, { evidence: { pullFor: async () => ({ state, number: 12 }) } }), []);
  }
  assert.deepEqual(await alertsOf(env, { evidence: { pullFor: async () => null } }), []);
});

test("a held lease whose issue is closed raises an alert", async (t) => {
  const env = await heldKey(t);
  assert.deepEqual(await alertsOf(env, { issues: { get: async () => ({ state: "CLOSED" }) } }), ["7: its issue is closed but the lease is still held"]);
  assert.deepEqual(await alertsOf(env, { issues: { get: async () => ({ state: "OPEN" }) } }), []);
});

test("a failed lookup is an alert and the table is still returned", async (t) => {
  const env = await heldKey(t);
  const table = await listAll(env.kit(SESSION_A, { evidence: { pullFor: async () => { throw new Error("rate limited"); } } }));
  assert.deepEqual(table.alerts, ["7: could not check its pull request or issue: rate limited"]);
  assert.equal(table.leased.length, 1);
});

test("a released lease raises no closed alert", async (t) => {
  const env = await heldKey(t);
  const extra = { evidence: { pullFor: async () => ({ state: "merged", number: 12 }) }, issues: { get: async () => ({ state: "CLOSED" }) } };
  assert.equal((await alertsOf(env, extra)).length, 2);
  const { run } = await import("../../plugins/calmer/skills/calmer/scripts/commands/release.mjs");
  const released = await run(["7"], { output, ...env.runtime(SESSION_A, extra) });
  assert.equal(released.exit, 0, released.lines?.join("\n"));
  assert.deepEqual(await alertsOf(env, extra), []);
});

test("remote-only pull requests of mine are listed and a failing provider is an alert", async (t) => {
  const env = await heldKey(t);
  const mine = [{ branch: "fix/7-it", number: 1, title: "held" }, { branch: "feat/other", number: 2, title: "Other" }];
  const listed = await listAll(env.kit(SESSION_A, { evidence: { openPullsOfMine: async () => mine } }));
  assert.deepEqual(listed.remote, [{ branch: "feat/other", number: 2, title: "Other" }]);
  const failed = await listAll(env.kit(SESSION_A, { evidence: { openPullsOfMine: async () => { throw new Error("unknown viewer"); } } }));
  assert.deepEqual(failed.remote, []);
  assert.deepEqual(failed.alerts, ["remote-only pull requests of mine could not be listed: unknown viewer"]);
});
