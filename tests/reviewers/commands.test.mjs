import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import * as request from "../../plugins/calmer/skills/calmer/scripts/commands/pr-request-reviews.mjs";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { OLD, bot, person, requestedRow, reviewRow, snapshotOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const eventSchema = compileSchema(JSON.parse(readFileSync(new URL("../fixtures/contracts/schemas/events.schema.json", import.meta.url), "utf8")));

const patient = () => {
  let sleeps = 0;
  return async () => {
    if ((sleeps += 1) > 500) throw new Error("the watch did not end");
  };
};

function ctxOf({ snapshots, after, config = { "review.reviewers": dana }, extra = {} } = {}) {
  const provider = createFakeProvider();
  const log = [];
  let at = 0;
  provider.changeHost.snapshot = async () => (log.length > 0 && after !== undefined ? after : snapshots[Math.min(at++, snapshots.length - 1)]);
  provider.changeHost.requestReviews = async (ref, wanted) => { log.push(wanted); return {}; };
  const output = [];
  return { ctx: { changeHost: provider.changeHost, identity, runtime: { config: (key) => config[key] }, sleep: patient(), random: () => 0.5, output: { line: async (text) => output.push(text) }, ...extra }, log, output, provider };
}

test("both commands carry their meta and usage, and refuse missing, extra and unknown arguments with a usage exit", async () => {
  for (const command of [request, watch]) {
    assert.equal(typeof command.meta.description, "string");
    assert.equal(command.meta.summary, undefined);
    assert.equal(command.meta.surfaces, "none");
    assert.deepEqual(command.meta.needs, ["github"]);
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
  const world = ctxOf({ snapshots: [snapshotOf()], extra: { runtime: { config: () => { throw new Error("no such key"); } } } });
  const result = await request.run(["7"], world.ctx);
  assert.deepEqual([result.exit, world.log.length], [0, 0]);
});

test("request-reviews re-requests a reviewer whose review is out of date through the real planner, in the one requestReviews call", async () => {
  const docsOnly = { dana: { ...dana.dana, when: { paths: ["docs/**"] } } };
  const outOfDate = { reviews: [reviewRow(person("dana"), "changes_requested", OLD)], decision: "changes_requested", mergeState: "blocked" };
  const world = ctxOf({ snapshots: [snapshotOf(outOfDate)], after: snapshotOf({ ...outOfDate, requested: [requestedRow(person("dana"))] }), config: { "review.reviewers": docsOnly } });
  const result = await request.run(["7"], world.ctx);
  assert.equal(result.exit, 0);
  assert.deepEqual(world.log.map((wanted) => [wanted.userLogins, wanted.union]), [[["dana"], true]]);
});

test("a reviewer whose review is out of date is not re-requested once the review budget of the pull request is spent", async () => {
  const outOfDate = { reviews: [reviewRow(person("dana"), "changes_requested", OLD)], decision: "changes_requested", mergeState: "blocked", history: { ciRedHeads: [], reviewRedHeads: ["h1", "h2", "h3", "h4"] } };
  const docsOnly = { dana: { ...dana.dana, when: { paths: ["docs/**"] } } };
  const world = ctxOf({ snapshots: [snapshotOf(outOfDate)], config: { "review.reviewers": docsOnly } });
  const result = await request.run(["7"], world.ctx);
  assert.deepEqual([result.exit, world.log.length], [0, 0]);
});

test("the reviewer map reaches the outcomes: a gate bot that did not answer in time is asked again, an advisory bot is not", async () => {
  const robot = (rules) => ({ robot: { kind: "bot", who: "reviewer[bot]", id: "id-reviewer", when: "always", rules } });
  const silent = snapshotOf({ requested: [requestedRow(bot("reviewer"))], decision: "review_required", mergeState: "blocked" });
  const now = () => Date.parse("2026-12-01T09:25:00.000Z");
  const gate = ctxOf({ snapshots: [silent], after: silent, config: { "review.reviewers": robot({ mode: "gate" }) }, extra: { now } });
  assert.equal((await request.run(["7"], gate.ctx)).exit, 0);
  assert.deepEqual(gate.log.map((wanted) => [wanted.userLogins, wanted.botLogins]), [[[], ["reviewer[bot]"]]]);
  const advisory = ctxOf({ snapshots: [silent], after: silent, config: { "review.reviewers": robot({}) }, extra: { now } });
  assert.equal((await request.run(["7"], advisory.ctx)).exit, 0);
  assert.equal(advisory.log.length, 0);
});

test("pr watch prints events as frozen JSON lines, one per change, and exits with the attention exit", async () => {
  const answers = [
    { verdict: "waiting", event: "ci", reason: "ci_running", needs_you: false, exit: 3 },
    { verdict: "waiting", event: "ci", reason: "ci_running", needs_you: false, exit: 3 },
    { verdict: "you", event: "review", reason: "changes_requested", needs_you: true, exit: 4, since: "2026-12-01T09:00:00.000Z", who: [person("dana")] },
  ];
  const world = ctxOf({ snapshots: [snapshotOf()], extra: { attention: () => answers.shift(), now: () => Date.parse("2026-12-01T10:00:00.000Z") } });
  const result = await watch.run(["7", "--events"], world.ctx);
  assert.equal(result.exit, 4);
  assert.equal(world.output.length, 2);
  for (const text of world.output) assert.deepEqual(eventSchema(JSON.parse(text)), []);
});

test("pr watch in words shows the wait, and --bounded ends with exit 3 and the last state", async () => {
  const waiting = { verdict: "waiting", event: "review", reason: "review_pending", needs_you: false, exit: 3, since: "2026-12-01T09:00:00.000Z", who: [person("dana")] };
  let time = Date.parse("2026-12-01T10:00:00.000Z");
  const world = ctxOf({ snapshots: [snapshotOf()], extra: { attention: () => waiting, now: () => time, sleep: async (ms) => { time += ms; } } });
  const result = await watch.run(["7", "--bounded", "120"], world.ctx);
  assert.equal(result.exit, 3);
  assert.match(world.output[0], /review_pending.*waiting 1\.0 hours on dana/);
  assert.equal(world.output.at(-1), "still waiting: review_pending");
});

const redCheck = { name: "test", required: true, state: "completed", result: "failure", attempt: 1, failureClass: null };
const redCi = { ci: { state: "completed", result: "failure" }, checks: [redCheck] };

test("pr watch without an injected attention runs the real attention: merged ends with exit 0 and a spent round budget with exit 4", async () => {
  const merged = ctxOf({ snapshots: [snapshotOf({ queue: { state: "merged" } })] });
  assert.equal((await watch.run(["7", "--events"], merged.ctx)).exit, 0);
  assert.equal(JSON.parse(merged.output[0]).event, "merged");
  const spent = ctxOf({ snapshots: [snapshotOf({ ...redCi, history: { ciRedHeads: ["h1", "h2", "h3"], reviewRedHeads: [] } })] });
  assert.equal((await watch.run(["7", "--events"], spent.ctx)).exit, 4);
  assert.equal(JSON.parse(spent.output[0]).reason, "round_cap_ci");
});

test("a red check is the user's turn without a lease, and the agent's turn with the lease of this pull request, which ends the watch at once", async () => {
  const red = snapshotOf({ ...redCi, history: { ciRedHeads: ["h1"], reviewRedHeads: [] } });
  const alone = ctxOf({ snapshots: [red] });
  assert.deepEqual([(await watch.run(["7", "--events"], alone.ctx)).exit, JSON.parse(alone.output[0]).needs_you], [4, true]);
  let time = Date.parse("2026-12-01T10:00:00.000Z");
  const leased = ctxOf({ snapshots: [red], extra: { lease: { key: "ENG-12", branch: "feat/eng-12" }, now: () => time, sleep: async (ms) => { time += ms; } } });
  leased.provider.changeHost.pullFor = async (query) => ({ state: "open", number: 7, branch: query.branch });
  const result = await watch.run(["7", "--events", "--bounded", "120"], leased.ctx);
  assert.equal(result.exit, 3);
  assert.equal(JSON.parse(leased.output[0]).needs_you, false);
  assert.equal(leased.output.length, 1);
  assert.equal(time, Date.parse("2026-12-01T10:00:00.000Z"));
});

test("the merge permission of the config is the authority of attention: scoped takes a small bot update, ask and never hand it to the user", async () => {
  const bump = snapshotOf({ author: bot("dependabot"), headPushedAt: "2026-11-10T09:00:00.000Z", review: { pushRecordedAt: "2026-11-10T09:00:00.000Z" }, update: "patch", checks: [{ ...redCheck, result: "success" }] });
  const policy = { timeout_min: 15, round_cap: { ci: 2, review: 3 }, scoped: { update: "patch" } };
  for (const [merge, exit] of [["scoped", 0], ["ask", 4], ["never", 4]]) {
    const world = ctxOf({ snapshots: [bump], config: { "permissions.merge": merge }, extra: { policy, now: () => Date.parse("2026-12-01T10:00:00.000Z") } });
    assert.equal((await watch.run(["7"], world.ctx)).exit, exit, merge);
  }
});

test("the configured reviewers reach attention: a requested reviewer who has not answered is waited on and the watch stops with exit 0", async () => {
  const asked = snapshotOf({ requested: [requestedRow(person("dana"))], decision: "review_required", mergeState: "blocked" });
  let time = Date.parse("2026-12-01T10:00:00.000Z");
  const world = ctxOf({ snapshots: [asked], extra: { now: () => time, sleep: async (ms) => { time += ms; } } });
  const result = await watch.run(["7", "--events", "--bounded", "120"], world.ctx);
  assert.equal(result.exit, 0);
  assert.equal(JSON.parse(world.output[0]).reason, "review_pending");
});

test("a reviewer map that fails validation stops pr watch with exit 1 before any poll", async () => {
  const bad = { dana: { ...dana.dana, rules: { merge_style: "squash" } } };
  const world = ctxOf({ snapshots: [snapshotOf()], config: { "review.reviewers": bad } });
  const result = await watch.run(["7"], world.ctx);
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /"merge_style"/);
  assert.equal(world.provider.calls.length, 0);
});
