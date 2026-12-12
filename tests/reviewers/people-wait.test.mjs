import assert from "node:assert/strict";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { bot, person, requestedRow, snapshotOf, teamOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const ASKED = "2026-12-01T09:05:00.000Z";
const LEASE = { key: "ENG-12", branch: "fix/eng-12" };
const dana = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const both = { ...dana, robot: { kind: "bot", who: "reviewer[bot]", id: "id-reviewer", when: "always", rules: { mode: "gate" } } };
const WORDS = "PR 7 waits on dana since 2026-12-01 09:05 UTC, nothing for you yet.";

function world({ snapshot, reviewers = dana, lease = LEASE, carries = true, release = null, args = ["7", "--bounded", "5"] }) {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = async () => snapshot;
  provider.changeHost.pullFor = async () => (carries ? { number: 7 } : null);
  const released = [];
  const output = [];
  let time = Date.parse("2026-12-01T09:25:00.000Z");
  const ctx = {
    changeHost: provider.changeHost, identity, lease,
    runtime: { config: (key) => ({ "review.reviewers": reviewers })[key] },
    now: () => time, sleep: async (ms) => { time += ms; }, random: () => 0.5, output: { line: async (text) => output.push(text) },
    releaseKey: async (key) => (released.push(key), release ?? { exit: 0, lines: [`released ${key}`] }),
  };
  return { run: () => watch.run(args, ctx), released, output };
}

const askedDana = (extra = {}) => snapshotOf({ requested: [requestedRow(person("dana"), ASKED)], ...extra });

test("when only a person is asked the watch prints the waiting line, releases the lease once and stops with exit 0", async () => {
  const w = world({ snapshot: askedDana() });
  const result = await w.run();
  assert.equal(result.exit, 0);
  assert.deepEqual(w.released, ["ENG-12"]);
  assert.equal(w.output.at(-1), WORDS);
  assert.equal(w.output.filter((line) => line === WORDS).length, 1);
});

test("a team that was asked counts as people", async () => {
  const team = { "acme/core": { kind: "team", who: "acme/core", id: "team-acme/core", when: "always", rules: {} } };
  const asked = { id: "team-acme/core", login: "acme/core", kind: "unknown", association: "none", writeAccess: false };
  const w = world({ snapshot: snapshotOf({ requested: [requestedRow(asked, ASKED)], review: { requestedTeams: [teamOf("acme/core")] } }), reviewers: team });
  const result = await w.run();
  assert.equal(result.exit, 0);
  assert.equal(w.output.at(-1), "PR 7 waits on acme/core since 2026-12-01 09:05 UTC, nothing for you yet.");
});

test("a running check keeps the watch polling and releases nothing", async () => {
  const running = [{ name: "test", required: true, state: "running", result: null, attempt: 1, failureClass: null }];
  const w = world({ snapshot: askedDana({ checks: running }) });
  const result = await w.run();
  assert.equal(result.exit, 3);
  assert.deepEqual(w.released, []);
  assert.equal(w.output.includes(WORDS), false);
});

test("a queued pull request keeps the watch polling even while a person is asked", async () => {
  const w = world({ snapshot: askedDana({ queue: { position: 2, state: "enqueued" } }) });
  const result = await w.run();
  assert.equal(result.exit, 3);
  assert.deepEqual(w.released, []);
});

test("a gate bot inside its window keeps the watch polling even while a person is asked too", async () => {
  const snapshot = askedDana({ requested: [requestedRow(person("dana"), ASKED), requestedRow(bot("reviewer"), "2026-12-01T09:24:00.000Z")] });
  const w = world({ snapshot, reviewers: both });
  const result = await w.run();
  assert.equal(result.exit, 3);
  assert.deepEqual(w.released, []);
});

test("nobody asked and all green is ready for the user, not a people wait", async () => {
  const w = world({ snapshot: snapshotOf(), reviewers: {} });
  const result = await w.run();
  assert.equal(result.exit, 4);
  assert.deepEqual(w.released, []);
});

test("no lease means nothing to release and the line is still printed", async () => {
  const w = world({ snapshot: askedDana(), lease: null });
  const result = await w.run();
  assert.equal(result.exit, 0);
  assert.deepEqual(w.released, []);
  assert.equal(w.output.at(-1), WORDS);
});

test("a lease that belongs to another pull request is not released", async () => {
  const w = world({ snapshot: askedDana(), carries: false });
  const result = await w.run();
  assert.equal(result.exit, 0);
  assert.deepEqual(w.released, []);
});

test("a release that fails is shown and its exit code ends the watch", async () => {
  const w = world({ snapshot: askedDana(), release: { exit: 4, lines: ["ENG-12 is held by another session"] } });
  const result = await w.run();
  assert.equal(result.exit, 4);
  assert.equal(w.output.at(-1), "ENG-12 is held by another session");
});

test("json events end the same way and print no extra words", async () => {
  const w = world({ snapshot: askedDana(), args: ["7", "--events", "--bounded", "5"] });
  const result = await w.run();
  assert.equal(result.exit, 0);
  assert.deepEqual(w.released, ["ENG-12"]);
  assert.equal(w.output.every((line) => line.startsWith("{")), true);
});
