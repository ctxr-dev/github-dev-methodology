import assert from "node:assert/strict";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { productionContext } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { heldLeaseOf } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/held-lease.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { snapshotOf } from "../reviewers/lib/snapshots.mjs";
import { composeWorld } from "../seams/lib/compose-world.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SESSION_A, SESSION_B, makeEnv } from "./lib/env.mjs";
import { holdLease } from "./lib/hold.mjs";

const HOLDER_ENV = Object.freeze({ CLAUDE_CODE_SESSION_ID: SESSION_A.id });
const START = Date.parse("2026-12-01T10:00:00.000Z");
const DANA = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const REDS = { ci: { state: "completed", result: "failure" }, checks: [{ name: "test", required: true, state: "completed", result: "failure", attempt: 1, failureClass: null }], history: { ciRedHeads: ["h1"], reviewRedHeads: [] } };

const placeOfEnv = (env) => {
  const { repository } = env.kit();
  return { path: repository.root, commonDir: repository.commonDir };
};
const placeOfWorld = (world) => ({ path: world.repo, commonDir: join(world.repo, ".git") });
const lookup = (env, session = SESSION_A, extra = {}) => heldLeaseOf({ runtime: env.runtime(session, extra) });

const redHost = () => ({
  id: "fake-github", hosts: ["github.com"], trackerKinds: ["github"], hostBound: true,
  guardPatterns: () => [],
  create: () => {
    const provider = createFakeProvider();
    provider.changeHost.snapshot = async () => snapshotOf(REDS);
    provider.changeHost.pullFor = async ({ branch }) => ({ state: "open", number: 7, branch });
    return provider;
  },
});

async function watched(world) {
  let time = START;
  const seams = { account: world.account, env: world.env, cwd: world.repo, assertSendable: async () => {}, registry: Object.freeze([redHost()]) };
  const written = [];
  const output = createOutput({ out: (text) => written.push(text), err: () => {}, masker: seededMasker() });
  const makeContext = (base) => productionContext(seams)({ ...base, reviewers: DANA, now: () => time, sleep: async (ms) => { time += ms; }, random: () => 0.5 });
  const exit = await main(["pr", "watch", "7", "--events", "--bounded", "120"], { output, loadMasker: async () => seededMasker(), makeContext });
  return { exit, events: written.join("").split("\n").filter((line) => line !== "").map((line) => JSON.parse(line)) };
}

test("the lease that this session holds at this folder is found with its key and branch", async (t) => {
  const env = makeEnv(t);
  await holdLease({ home: env.home, ...placeOfEnv(env) });
  const found = lookup(env);
  assert.deepEqual([found.key, found.branch, found.session_id, found.state], ["ABC-1", "feat/abc-1", SESSION_A.id, "held"]);
});

test("a lease of another session, a released lease and a lease of another folder are no lease of this session", async (t) => {
  const cases = [["another session", { session: SESSION_B }], ["a released lease", { state: "released" }], ["another folder", { path: "/somewhere/else" }]];
  for (const [name, options] of cases) {
    const env = makeEnv(t);
    await holdLease({ home: env.home, ...placeOfEnv(env), ...options });
    assert.equal(lookup(env), null, name);
  }
});

test("a sub-agent shares the lease of its root session, and the main checkout of the repository holds no lease", async (t) => {
  const env = makeEnv(t);
  await holdLease({ home: env.home, ...placeOfEnv(env) });
  const sub = { client: "claude", id: "sess-A-sub", agentKind: "sub", parentId: SESSION_A.id };
  assert.equal(lookup(env, sub).key, "ABC-1");
  assert.equal(lookup(env, SESSION_A, { cwd: env.base }), null);
});

test("without a Calmer home no lease is found, and nothing is read from the folder", async (t) => {
  const env = makeEnv(t);
  await holdLease({ home: env.home, ...placeOfEnv(env) });
  assert.equal(heldLeaseOf({ accountHome: join(env.base, "no-account"), cwd: env.repo, env: {} }), null);
});

test("lease is a lazy property of the production context: nothing is read until it is asked for", async (t) => {
  const w = composeWorld(t, { extraEnv: HOLDER_ENV });
  const { dir } = await holdLease({ home: w.home, ...placeOfWorld(w) });
  writeFileSync(join(dir, "2.json"), '{"v": 2, "key": "ABC');
  const ctx = await w.context();
  assert.equal(Object.keys(ctx).includes("lease"), false);
  assert.deepEqual(readdirSync(dir), ["1.json", "2.json"]);
  assert.equal(ctx.lease.key, "ABC-1");
  assert.ok(readdirSync(dir).some((name) => name.startsWith("2.json.corrupt-")));
});

test("the production lease is read again on every access, so a lease taken during a watch is seen", async (t) => {
  const w = composeWorld(t, { extraEnv: HOLDER_ENV });
  const ctx = await w.context();
  assert.equal(ctx.lease, null);
  await holdLease({ home: w.home, ...placeOfWorld(w) });
  assert.equal(ctx.lease.key, "ABC-1");
});

test("the production context has no lease outside a repository and on an account without a Calmer home", async (t) => {
  const w = composeWorld(t, { extraEnv: HOLDER_ENV });
  await holdLease({ home: w.home, ...placeOfWorld(w) });
  assert.equal((await w.context(w.plain)).lease, null);
  assert.equal((await composeWorld(t, { configured: false }).context()).lease, null);
});

test("pr watch on the real entry point hands a red check to the session that holds the lease and to the user otherwise", async (t) => {
  const own = composeWorld(t, { extraEnv: HOLDER_ENV });
  await holdLease({ home: own.home, ...placeOfWorld(own) });
  const foreign = composeWorld(t, { extraEnv: HOLDER_ENV });
  await holdLease({ home: foreign.home, ...placeOfWorld(foreign), session: SESSION_B });
  const none = composeWorld(t, { extraEnv: HOLDER_ENV });
  const [held, other, alone] = [await watched(own), await watched(foreign), await watched(none)];
  assert.deepEqual([held.exit, held.events[0].needs_you], [3, false]);
  assert.deepEqual([other.exit, other.events[0].needs_you], [4, true]);
  assert.deepEqual([alone.exit, alone.events[0].needs_you], [4, true]);
});
