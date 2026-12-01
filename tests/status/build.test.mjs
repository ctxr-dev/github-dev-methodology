import assert from "node:assert/strict";
import { test } from "node:test";
import { baseSnapshot, NOW as VERDICT_NOW, PEOPLE, POLICY, REVIEWERS } from "../outcomes/lib/world.mjs";
import { load, readJson } from "./lib/paths.mjs";

const { buildStatus, withPullState } = await load("core/status/build.mjs");
const { attention } = await load("core/attention.mjs");
const { envelope } = await load("core/output.mjs");
const golden = readJson("tests/fixtures/contracts/status.json");

const lease = (key, created) => ({ key, state: "held", created_at: created });
const entry = (number, key = `ENG-${number}`) => ({ key, branch: `feat/eng-${number}`, path: `/work/o-r/${key}`, tip: `tip${number}`, lease: lease(key, "2026-12-01T08:00:00.000Z") });
const person = (login) => ({ id: login, login, kind: "human", association: "member", writeAccess: true });

const VERDICTS = {
  12: { verdict: "you", reason: "check_action_required", since: "2026-12-01T09:31:00.000Z", needs_you: true, who: [person("octo")] },
  13: { verdict: "waiting", reason: "review_pending", since: "2026-12-01T14:02:00.000Z", needs_you: false, who: [person("dana")] },
  14: { verdict: "agent", reason: "changes_requested", since: "2026-12-01T10:15:00.000Z", needs_you: false, who: [person("octo")] },
  11: { verdict: "done", reason: "merged", since: "2026-11-30T16:40:00.000Z", needs_you: false, who: [] },
};

const stubServices = (extra = {}) => ({
  pullFor: async ({ branch }) => ({ number: Number(branch.slice(-2)), state: "open" }),
  snapshotOf: async (pull) => ({ number: pull.number, queue: null }),
  judge: (snapshot) => VERDICTS[snapshot.number],
  ...extra,
});

test("a repo with one row in each group builds the golden data of the frozen contract", async () => {
  const built = await buildStatus({ repo: "o/r", owned: [entry(11), entry(12), entry(13), entry(14)], foreign: [{ path: "/work/o-r/other", branch: null }], services: stubServices() });
  assert.deepEqual(built.data, golden.data);
  assert.deepEqual(built.warnings, []);
  assert.deepEqual(envelope({ ok: true, data: built.data, warnings: built.warnings, errors: [] }), golden);
});

const realJudge = (overrides = {}) => (snapshot, held) => attention({ snapshot, reviewers: { dana: REVIEWERS.dana }, policy: POLICY, authority: "ask", lease: held, now: VERDICT_NOW, ...overrides });
const snapshotWith = (patch) => async () => ({ ...baseSnapshot(), ...patch });
const POSITIONED = { number: 12, state: "enqueued", position: 4 };

test("an enqueued pull request stays under Waiting and never under Done", async () => {
  const services = stubServices({
    pullFor: async () => ({ number: 12, state: "enqueued", position: 2 }),
    snapshotOf: snapshotWith({}),
    judge: realJudge(),
  });
  const { data } = await buildStatus({ repo: "o/r", owned: [entry(12)], foreign: [], services });
  assert.deepEqual([data.waiting.length, data.done.length], [1, 0]);
  assert.deepEqual([data.waiting[0].state, data.waiting[0].reason], ["waiting", "queued"]);
});

test("the queue position of an enqueued pull request reaches the details of its row", async () => {
  const services = stubServices({ pullFor: async () => POSITIONED, snapshotOf: snapshotWith({}), judge: realJudge() });
  const { data, details } = await buildStatus({ repo: "o/r", owned: [entry(12)], foreign: [], services });
  assert.equal(details.get(data.waiting[0]).position, 4);
});

test("a merged pull request and a closed one are Done, from the verdict of attention", async () => {
  for (const [state, reason] of [["merged", "merged"], ["closed", "closed"]]) {
    const services = stubServices({ pullFor: async () => ({ number: 12, state }), snapshotOf: snapshotWith({}), judge: realJudge() });
    const { data } = await buildStatus({ repo: "o/r", owned: [entry(12)], foreign: [], services });
    assert.deepEqual(data.done.map((row) => [row.state, row.reason, row.needs_you]), [["done", reason, false]], state);
  }
});

test("the pull request state reaches attention as the queue of the snapshot, and an open pull request is left as read", () => {
  const read = baseSnapshot();
  assert.deepEqual(withPullState(read, { number: 12, state: "merged" }).queue, { position: 0, state: "merged" });
  assert.deepEqual(withPullState(read, { number: 12, state: "closed" }).queue, { position: 0, state: "closed" });
  assert.deepEqual(withPullState(read, { number: 12, state: "enqueued", position: 3 }).queue, { position: 3, state: "enqueued" });
  assert.equal(withPullState(read, { number: 12, state: "open" }), read);
});

test("status and pr watch read one verdict: a snapshot whose verdict is you puts the row in Needs you", async () => {
  const patch = { checks: [{ name: "test", required: true, state: "completed", result: "needs_action", attempt: 1, failureClass: null }], ci: { state: "completed", result: "needs_action" } };
  const services = stubServices({ pullFor: async () => ({ number: 12, state: "open" }), snapshotOf: snapshotWith(patch), judge: realJudge() });
  const { data } = await buildStatus({ repo: "o/r", owned: [entry(12)], foreign: [], services });
  const watch = attention({ snapshot: { ...baseSnapshot(), ...patch }, reviewers: { dana: REVIEWERS.dana }, policy: POLICY, authority: "ask", lease: lease("ENG-12"), now: VERDICT_NOW });
  assert.deepEqual([watch.verdict, watch.needs_you], ["you", true]);
  assert.deepEqual(data.needs_you.map((row) => [row.state, row.reason, row.needs_you]), [[watch.verdict, watch.reason, watch.needs_you]]);
});

test("without a pull request a held lease stays with the agent and a released one has no row", async () => {
  const none = stubServices({ pullFor: async () => null });
  const released = { ...entry(8), lease: { key: "ENG-8", state: "released", created_at: "2026-12-01T07:00:00.000Z" } };
  const built = await buildStatus({ repo: "o/r", owned: [entry(9), released], foreign: [], services: none });
  assert.deepEqual(built.data.holds_lease.map((row) => [row.key, row.pr, row.state, row.reason, row.since, row.needs_you]), [["ENG-9", null, null, null, "2026-12-01T08:00:00.000Z", false]]);
  assert.deepEqual([built.data.done, built.data.needs_you, built.data.waiting], [[], [], []]);
});

test("a released lease whose pull request waits for review keeps its row, because the pull request is still alive", async () => {
  const released = { ...entry(13), lease: { key: "ENG-13", state: "released", created_at: "2026-12-01T07:00:00.000Z" } };
  const built = await buildStatus({ repo: "o/r", owned: [released], foreign: [], services: stubServices() });
  assert.deepEqual(built.data.waiting.map((row) => [row.key, row.pr, row.reason]), [["ENG-13", 13, "review_pending"]]);
});

test("judge gets the lease only while it is held, because a released lease means nobody holds the work", async () => {
  const seen = [];
  const services = stubServices({ judge: (snapshot, held) => { seen.push([snapshot.number, held?.state ?? null]); return VERDICTS[snapshot.number]; } });
  const released = { ...entry(13), lease: { key: "ENG-13", state: "released", created_at: "2026-12-01T07:00:00.000Z" } };
  await buildStatus({ repo: "o/r", owned: [entry(12), released], foreign: [], services });
  assert.deepEqual(seen, [[12, "held"], [13, null]]);
});

test("a pull request that cannot be read is a warning and the row stays with the agent", async () => {
  const services = stubServices({ snapshotOf: async () => { throw new Error("the host is down"); } });
  const built = await buildStatus({ repo: "o/r", owned: [entry(12)], foreign: [], services });
  assert.deepEqual(built.data.holds_lease.map((row) => [row.key, row.pr, row.state]), [["ENG-12", 12, null]]);
  assert.equal(built.warnings.length, 1);
  assert.match(built.warnings[0], /ENG-12.*pull request 12.*the host is down/);
});

test("a lookup that throws, or no lookup at all, makes a row with no pull request and never an error", async () => {
  const thrown = await buildStatus({ repo: "o/r", owned: [entry(12)], foreign: [], services: stubServices({ pullFor: async () => { throw new Error("rate limit"); } }) });
  assert.deepEqual([thrown.data.holds_lease[0].pr, thrown.warnings.length], [null, 1]);
  const absent = await buildStatus({ repo: "o/r", owned: [entry(12)], foreign: [], services: { pullFor: null, snapshotOf: null, judge: null } });
  assert.deepEqual([absent.data.holds_lease[0].pr, absent.warnings], [null, []]);
});

test("the verdict of an agent that waits on a person keeps who for the plain line", async () => {
  const built = await buildStatus({ repo: "o/r", owned: [entry(13)], foreign: [], services: stubServices() });
  assert.deepEqual(built.details.get(built.data.waiting[0]).who.map((who) => who.login), ["dana"]);
  assert.ok(PEOPLE.dana);
});
