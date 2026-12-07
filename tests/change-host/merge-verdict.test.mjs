import assert from "node:assert/strict";
import { test } from "node:test";
import * as merge from "../../plugins/calmer/skills/calmer/scripts/commands/merge.mjs";
import { SHA, reviewer, snapshotOf } from "./transport-stub.mjs";

const identity = { host: "github.com", owner: "acme", repo: "widgets" };
const GATE = { id: "gate-bot", login: "gate[bot]", kind: "bot", association: "none", writeAccess: false };
const REVIEWERS = {
  dana: { kind: "human", who: "dana", id: "dana", when: "always", rules: {} },
  gate: { kind: "bot", who: "gate[bot]", id: "gate-bot", when: "always", rules: { mode: "gate" } },
};
const PULL = { title: "feat: add x", body: "", base: "main", labels: [], files: [{ path: "a.mjs", additions: 10, deletions: 0 }], filesComplete: true, commits: [{ sha: SHA, message: "feat: add x" }], commitsComplete: true };
const gateThread = { id: "T1", author: GATE, resolved: false, outdated: false, lastAuthor: GATE, commenters: [GATE], severity: "top" };
const approval = reviewer("alice", "approved", "2026-12-01T11:00:00.000Z");

function world({ snapshot = {}, config = {} } = {}) {
  const calls = [];
  const changeHost = {
    snapshot: async (ref, options) => { calls.push(["snapshot", ref.number, options]); return { ...snapshotOf(snapshot), pull: PULL }; },
    merge: async (ref, options) => { calls.push(["merge", ref.number, options]); return { accepted: true }; },
    queue: async () => ({ state: "merged" }),
  };
  const output = [];
  const runtime = { config: (key) => config[key], now: () => Date.parse("2026-12-02T10:00:00.000Z"), cwd: process.cwd() };
  return { ctx: { changeHost, identity, runtime, sleep: async () => {}, output: { line: async (text) => output.push(text) } }, calls, output };
}

const wrote = (calls) => calls.some((call) => call[0] === "merge");

test("a configured reviewer's changes_requested, with GitHub's decision none, refuses the merge under ask and scoped and names the outcome", async () => {
  const snapshot = { decision: "none", reviews: [approval, reviewer("dana", "changes_requested", "2026-12-01T12:00:00.000Z")] };
  for (const authority of ["ask", "scoped"]) {
    const { ctx, calls, output } = world({ snapshot, config: { "permissions.merge": authority, "review.reviewers": { dana: REVIEWERS.dana } } });
    const result = await merge.run(["7"], ctx);
    assert.equal(result.exit, 3, authority);
    assert.equal(wrote(calls), false, authority);
    assert.ok(output.includes("outcomes: dana changes_requested"), authority);
    assert.ok(result.lines.includes("not ready: dana asked for changes."), authority);
    assert.equal(result.data.merged, false);
  }
});

test("an open top-severity thread of a gate reviewer refuses the merge and the evidence lines name the gate", async () => {
  const { ctx, calls, output } = world({ snapshot: { threads: [gateThread], reviews: [approval] }, config: { "review.reviewers": { gate: REVIEWERS.gate } } });
  const result = await merge.run(["7"], ctx);
  assert.equal(result.exit, 3);
  assert.equal(wrote(calls), false);
  assert.deepEqual(output.slice(0, 3), [`head: ${SHA}`, "checks: build success (required)", "reviews: alice approved"]);
  assert.ok(output.includes("outcomes: gate changes_requested"));
  assert.ok(result.lines.includes("not ready: gate asked for changes."));
});

test("an all-green pull request with nothing blocking merges and prints no outcomes line", async () => {
  const { ctx, calls, output } = world({ snapshot: { reviews: [approval, reviewer("dana", "approved", "2026-12-01T11:30:00.000Z")] }, config: { "review.reviewers": { dana: REVIEWERS.dana } } });
  const result = await merge.run(["7"], ctx);
  assert.equal(result.exit, 0);
  assert.equal(wrote(calls), true);
  assert.equal(output.some((line) => line.startsWith("outcomes:")), false);
});

test("a reviewer map that fails validation refuses the merge with exit 1 before anything is judged", async () => {
  const bad = { dana: { ...REVIEWERS.dana, rules: { merge_style: "squash" } } };
  const { ctx, calls } = world({ snapshot: { reviews: [approval] }, config: { "review.reviewers": bad } });
  const result = await merge.run(["7"], ctx);
  assert.equal(result.exit, 1);
  assert.equal(wrote(calls), false);
});
