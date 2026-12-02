import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { UPSTREAM, recordFile } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { closedWords } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/closed-contribution.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, snapshotOf } from "./lib/snapshots.mjs";

const upstream = { host: UPSTREAM.host, owner: UPSTREAM.owner, repo: UPSTREAM.repo };
const dana = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const waiting = { verdict: "agent", event: "review", reason: "review_pending", needs_you: false, exit: 3, since: "2026-12-01T09:00:00.000Z", who: [person("dana")] };
const FIX_SEVEN = [{ id: "fix-1", key: "FIX-1", pull: 7 }];

function world(t, { states = ["closed"], records = FIX_SEVEN, identity = upstream, release = null } = {}) {
  const home = mkdtempSync(join(tmpdir(), "calmer-watch-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const record of records) {
    mkdirSync(dirname(recordFile(home, record.id)), { recursive: true });
    writeFileSync(recordFile(home, record.id), JSON.stringify(record));
  }
  const provider = createFakeProvider();
  const reads = [];
  const released = [];
  const output = [];
  let polls = 0;
  let time = Date.parse("2026-12-01T10:00:00.000Z");
  provider.changeHost.snapshot = async () => snapshotOf();
  provider.changeHost.queue = async () => {
    const state = states[Math.min(polls, states.length - 1)];
    polls += 1;
    reads.push(state);
    if (state instanceof Error) throw state;
    return { state };
  };
  const ctx = {
    changeHost: provider.changeHost, identity, runtime: { home, config: (key) => ({ "review.reviewers": dana })[key] }, attention: () => waiting,
    now: () => time, sleep: async (ms) => { time += ms; }, random: () => 0.5, output: { line: async (text) => output.push(text) },
    releaseKey: async (key) => (released.push(key), release ?? { exit: 0, lines: [`released ${key}`] }),
  };
  return { ctx, reads, released, output };
}

test("a contribution that the maintainers closed ends the watch with the approved words and releases its work key once", async (t) => {
  const w = world(t);
  const result = await watch.run(["7"], w.ctx);
  assert.equal(result.exit, 0);
  assert.deepEqual(w.released, ["FIX-1"]);
  assert.match(w.output[0], /closed: closed/);
  assert.equal(w.output.at(-1), closedWords());
  assert.equal(w.output.length, 2);
});

test("a contribution that is closed while the watch runs is noticed on the poll that follows", async (t) => {
  const w = world(t, { states: ["open", "open", "closed"] });
  const result = await watch.run(["7", "--bounded", "600"], w.ctx);
  assert.equal(result.exit, 0);
  assert.equal(w.reads.length, 3);
  assert.deepEqual(w.released, ["FIX-1"]);
});

test("an open contribution is never released, and a failed state read is not a close", async (t) => {
  const w = world(t, { states: [new Error("the read failed"), "open", "merged"] });
  const result = await watch.run(["7", "--bounded", "120"], w.ctx);
  assert.equal(result.exit, 3);
  assert.deepEqual(w.released, []);
  assert.equal(w.reads.length, 2);
});

test("a pull request that is no contribution costs no state read and releases nothing", async (t) => {
  const cases = {
    "another repository": { identity: { host: "github.com", owner: "o", repo: "r" } },
    "no record": { records: [] },
    "another number": { records: [{ id: "fix-2", key: "FIX-2", pull: 9 }] },
  };
  for (const [name, options] of Object.entries(cases)) {
    const w = world(t, options);
    const result = await watch.run(["7", "--bounded", "60"], w.ctx);
    assert.equal(result.exit, 3, name);
    assert.deepEqual([w.reads, w.released], [[], []], name);
  }
});

test("with --json the close is one event and no words, and a release that fails ends the watch with its own exit and lines", async (t) => {
  const quiet = world(t);
  assert.equal((await watch.run(["7", "--json"], quiet.ctx)).exit, 0);
  assert.equal(quiet.output.length, 1);
  assert.equal(JSON.parse(quiet.output[0]).event, "closed");
  assert.deepEqual(quiet.released, ["FIX-1"]);
  const failing = world(t, { release: { exit: 4, lines: ["FIX-1 is held by another session"] } });
  const result = await watch.run(["7"], failing.ctx);
  assert.equal(result.exit, 4);
  assert.deepEqual(failing.output.slice(-2), [closedWords(), "FIX-1 is held by another session"]);
});
