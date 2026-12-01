import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import * as request from "../../plugins/calmer/skills/calmer/scripts/commands/pr-request-reviews.mjs";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, requestedRow, snapshotOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const eventSchema = compileSchema(JSON.parse(readFileSync(new URL("../fixtures/contracts/schemas/events.schema.json", import.meta.url), "utf8")));

function ctxOf({ snapshots, after, config = { "review.reviewers": dana }, extra = {} } = {}) {
  const provider = createFakeProvider();
  const log = [];
  let at = 0;
  provider.changeHost.snapshot = async () => (log.length > 0 && after !== undefined ? after : snapshots[Math.min(at++, snapshots.length - 1)]);
  provider.changeHost.requestReviews = async (ref, wanted) => { log.push(wanted); return {}; };
  const output = [];
  return { ctx: { changeHost: provider.changeHost, identity, config: (key) => config[key], sleep: async () => {}, random: () => 0.5, output: { line: async (text) => output.push(text) }, ...extra }, log, output, provider };
}

test("both commands carry a summary and usage, and refuse missing, extra and unknown arguments with a usage exit", async () => {
  for (const command of [request, watch]) {
    assert.equal(typeof command.meta.summary, "string");
    assert.match(command.meta.usage, /<pr>/);
    for (const args of [[], ["1", "2"], ["1", "--nope"]]) assert.equal((await command.run(args, ctxOf({ snapshots: [snapshotOf()] }).ctx)).exit, 2, args.join(" "));
  }
  assert.equal((await request.run(["not-a-pr"], ctxOf({ snapshots: [snapshotOf()] }).ctx)).exit, 2);
  assert.equal((await watch.run(["7", "--bounded", "0"], ctxOf({ snapshots: [snapshotOf()] }).ctx)).exit, 2);
});

test("on a profile with no change host both commands print the reason and make no call", async () => {
  const provider = createFakeProvider({ offers: { changeHost: false, workItems: true } });
  for (const command of [request, watch]) {
    const result = await command.run(["7"], { changeHost: provider.changeHost ?? null, identity });
    assert.deepEqual([result.exit, result.lines], [0, ["this profile does not use reviews"]]);
  }
  assert.equal(provider.calls.length, 0);
});

test("request-reviews asks the configured reviewer through requestReviews with union true, and --dry-run writes nothing", async () => {
  const world = ctxOf({ snapshots: [snapshotOf()], after: snapshotOf({ requested: [requestedRow(person("dana"))] }) });
  const dry = await request.run(["7", "--dry-run"], world.ctx);
  assert.deepEqual([dry.exit, world.log.length], [0, 0]);
  const done = await request.run(["7"], world.ctx);
  assert.equal(done.exit, 0);
  assert.deepEqual(world.log.map((wanted) => [wanted.userLogins, wanted.union]), [[["dana"], true]]);
});

test("a reviewer entry that overrides a fixed rule stops the command with exit 1 and names the rule", async () => {
  const bad = { dana: { ...dana.dana, rules: { merge_style: "squash" } } };
  const result = await request.run(["7"], ctxOf({ snapshots: [snapshotOf()], config: { "review.reviewers": bad } }).ctx);
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /"merge_style"/);
});

test("a failing config read means no reviewers and nothing is requested", async () => {
  const world = ctxOf({ snapshots: [snapshotOf()], extra: { config: () => { throw new Error("no such key"); } } });
  const result = await request.run(["7"], world.ctx);
  assert.deepEqual([result.exit, world.log.length], [0, 0]);
});

test("pr watch prints events as frozen JSON lines, one per change, and exits with the attention exit", async () => {
  const answers = [
    { verdict: "agent", event: "ci", reason: "ci_running", needs_you: false, exit: null },
    { verdict: "agent", event: "ci", reason: "ci_running", needs_you: false, exit: null },
    { verdict: "you", event: "review", reason: "changes_requested", needs_you: true, exit: 4, since: "2026-12-01T09:00:00.000Z", who: [person("dana")] },
  ];
  const world = ctxOf({ snapshots: [snapshotOf()], extra: { attention: () => answers.shift(), now: () => Date.parse("2026-12-01T10:00:00.000Z") } });
  const result = await watch.run(["7", "--events"], world.ctx);
  assert.equal(result.exit, 4);
  assert.equal(world.output.length, 2);
  for (const text of world.output) assert.deepEqual(eventSchema(JSON.parse(text)), []);
});

test("pr watch in words shows the wait, and --bounded ends with exit 3 and the last state", async () => {
  const waiting = { verdict: "agent", event: "review", reason: "review_pending", needs_you: false, exit: null, since: "2026-12-01T09:00:00.000Z", who: [person("dana")] };
  let time = Date.parse("2026-12-01T10:00:00.000Z");
  const world = ctxOf({ snapshots: [snapshotOf()], extra: { attention: () => waiting, now: () => time, sleep: async (ms) => { time += ms; } } });
  const result = await watch.run(["7", "--bounded", "120"], world.ctx);
  assert.equal(result.exit, 3);
  assert.match(world.output[0], /review_pending.*waiting 1\.0 hours on dana/);
  assert.equal(world.output.at(-1), "still waiting: review_pending");
});

test("pr watch without an attention module reports it as an error, not a crash", async () => {
  const world = ctxOf({ snapshots: [snapshotOf()] });
  const result = await watch.run(["7"], world.ctx);
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /attention module is not available/);
});
