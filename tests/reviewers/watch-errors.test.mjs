import assert from "node:assert/strict";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { watchPull } from "../../plugins/calmer/skills/calmer/scripts/core/watch/loop.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, snapshotOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const waiting = { verdict: "waiting", event: "review", reason: "review_pending", needs_you: false, exit: 3, since: "2026-12-01T09:00:00.000Z", who: [person("dana")] };

const clock = () => {
  let time = 0;
  return { now: () => time, sleep: async (ms) => { time += ms; } };
};
const dead = async () => { throw new Error("bad credentials"); };
const refused = () => { throw new Error("no poll succeeded, so nothing is judged"); };

test("a bounded watch whose every read fails ends with exit 1 and the error, never with a silent exit 3", async () => {
  for (const boundedSeconds of [1, 30, 100]) {
    const c = clock();
    const result = await watchPull({ changeHost: { snapshot: dead }, ref: {}, attention: refused, now: c.now, sleep: c.sleep, random: () => 0.5, boundedSeconds });
    assert.deepEqual([result.exit, result.error, result.last], [1, "bad credentials", null], String(boundedSeconds));
  }
});

test("a bounded watch that read once keeps exit 3 when the reads after it fail", async () => {
  const c = clock();
  let reads = 0;
  const changeHost = { snapshot: async () => ((reads += 1) === 1 ? snapshotOf() : dead()) };
  const result = await watchPull({ changeHost, ref: {}, attention: () => waiting, now: c.now, sleep: c.sleep, random: () => 0.5, boundedSeconds: 130 });
  assert.equal(result.exit, 3);
  assert.equal(result.error, undefined);
  assert.notEqual(result.last, null);
});

test("calmer pr watch --bounded with a dead token stops and reports instead of asking the harness to loop", async () => {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = dead;
  const c = clock();
  const ctx = { changeHost: provider.changeHost, identity, runtime: { config: (key) => ({ "review.reviewers": dana })[key] }, now: c.now, sleep: c.sleep, random: () => 0.5, output: { line: async () => {} } };
  const result = await watch.run(["7", "--bounded", "1"], ctx);
  assert.equal(result.exit, 1);
  assert.deepEqual(result.lines, ["calmer: the watch stopped: bad credentials"]);
});
