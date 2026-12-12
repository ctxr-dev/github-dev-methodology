import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { lineOf, tupleOf } from "../../plugins/calmer/skills/calmer/scripts/core/watch/line.mjs";
import { pollDelayMs } from "../../plugins/calmer/skills/calmer/scripts/core/request/poll.mjs";
import { LIMITS } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { watchPull } from "../../plugins/calmer/skills/calmer/scripts/core/watch/loop.mjs";
import { businessDays, waitOf } from "../../plugins/calmer/skills/calmer/scripts/core/watch/wait.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { HEAD, person, requestedRow, reviewRow, snapshotOf } from "./lib/snapshots.mjs";

const contracts = new URL("../fixtures/contracts/", import.meta.url);
const seed = readFileSync(new URL("events-seed.jsonl", contracts), "utf8").trim().split("\n").map((line) => JSON.parse(line));
const schema = compileSchema(JSON.parse(readFileSync(new URL("schemas/events.schema.json", contracts), "utf8")));

const clockAt = (start = Date.parse("2026-12-01T09:00:00.000Z")) => {
  const clock = { time: start, slept: [] };
  clock.now = () => clock.time;
  clock.sleep = async (ms) => { clock.slept.push(ms); clock.time += ms; };
  return clock;
};
const waiting = (reason = "review_pending") => ({ verdict: "waiting", event: "review", reason, needs_you: false, exit: 3, since: "2026-12-01T09:00:00.000Z", who: [person("dana")] });
const feed = (snapshots) => {
  const provider = createFakeProvider();
  let at = 0;
  provider.changeHost.snapshot = async () => {
    const next = snapshots[Math.min(at, snapshots.length - 1)];
    at += 1;
    if (next instanceof Error) throw next;
    return next;
  };
  return provider.changeHost;
};

test("the seed events golden is valid under the frozen schema and the line builder reproduces every seed line", () => {
  assert.equal(seed.length, 7);
  for (const line of seed) {
    assert.deepEqual(schema(line), [], JSON.stringify(line));
    const result = { verdict: "agent", event: line.event, reason: line.reason, needs_you: line.needs_you, exit: 3 };
    assert.deepEqual(lineOf(snapshotOf({ id: "github.com/o/r#7" }), result, line.ts), line);
    assert.deepEqual(Object.keys(lineOf(snapshotOf(), result, line.ts)), Object.keys(line));
  }
});

test("a repeated tuple is silent, a changed reason prints, and a changed exit prints even with the same reason", async () => {
  const lines = [];
  const clock = clockAt();
  const attention = (() => { const answers = [waiting(), waiting(), waiting("ci_running"), waiting("ci_running"), { ...waiting("ci_running"), exit: 0 }]; return () => answers.shift(); })();
  const result = await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention, now: clock.now, sleep: clock.sleep, random: () => 0.5, emit: (line) => lines.push(line) });
  assert.equal(result.exit, 0);
  assert.deepEqual(lines.map((line) => line.reason), ["review_pending", "ci_running", "ci_running"]);
  assert.deepEqual(lines.map((line) => line.sha), [HEAD, HEAD, HEAD]);
  assert.equal(tupleOf(waiting()), tupleOf({ ...waiting(), since: "later" }));
});

test("the exit code is the exit of attention: 4 on a needs-you stop, 1 on an error stop, 0 on done", async () => {
  for (const exit of [0, 1, 4]) {
    const clock = clockAt();
    const result = await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention: () => ({ ...waiting(), needs_you: exit === 4, exit }), now: clock.now, sleep: clock.sleep });
    assert.equal(result.exit, exit);
  }
});

test("an attention exit of 3 is not done: a waiting watch keeps polling, and any other exit ends it at once", async () => {
  const clock = clockAt();
  let polls = 0;
  const attention = () => (polls += 1) >= 6 ? { ...waiting(), exit: 4, needs_you: true } : { ...waiting(), exit: 3 };
  const result = await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention, now: clock.now, sleep: clock.sleep, random: () => 0.5 });
  assert.deepEqual([polls, result.exit, clock.slept.length], [6, 4, 5]);
  for (const exit of [0, 1, 4, 5, 6, 7]) {
    const stopped = clockAt();
    const ended = await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention: () => ({ ...waiting(), exit }), now: stopped.now, sleep: stopped.sleep });
    assert.deepEqual([ended.exit, stopped.slept.length], [exit, 0]);
  }
});

test("the turn of the agent ends the watch at once with the exit of attention, because waiting on it would never end", async () => {
  const clock = clockAt();
  let polls = 0;
  const attention = () => { polls += 1; return { ...waiting("ci_red"), verdict: "agent", exit: 3 }; };
  const result = await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention, now: clock.now, sleep: clock.sleep, random: () => 0.5, boundedSeconds: 300 });
  assert.deepEqual([polls, result.exit, clock.slept.length, result.last.result.reason], [1, 3, 0, "ci_red"]);
});

test("bounded 540 on a pull request that keeps waiting ends with exit 3 and the last state, within the bound", async () => {
  const clock = clockAt();
  const result = await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention: () => waiting(), now: clock.now, sleep: clock.sleep, random: () => 0.5, boundedSeconds: 540 });
  assert.equal(result.exit, 3);
  assert.equal(result.last.result.reason, "review_pending");
  assert.ok(clock.slept.reduce((total, ms) => total + ms, 0) <= 540000);
});

test("every interval between polls is within 60 s plus or minus 15 percent over 20 polls", async () => {
  const clock = clockAt();
  let draw = 0;
  const randoms = [0, 0.999999, 0.5, 0.25, 0.75];
  let polls = 0;
  await watchPull({ changeHost: feed([snapshotOf()]), ref: {}, attention: () => (polls += 1) >= 21 ? { ...waiting(), exit: 0 } : waiting(), now: clock.now, sleep: clock.sleep, random: () => randoms[draw++ % randoms.length] });
  assert.equal(clock.slept.length, 20);
  for (const ms of clock.slept) assert.ok(ms >= 51000 && ms <= 69000, String(ms));
  assert.equal(pollDelayMs(() => 0.5), LIMITS.pollMs);
});

test("unknownReads counts consecutive unknown merge states as 1, 2, 3 and resets on a known state; attention gets a copy it cannot keep", async () => {
  const clock = clockAt();
  const seen = [];
  const order = ["unknown", "unknown", "unknown", "clean", "unknown"].map((mergeState) => snapshotOf({ mergeState }));
  let at = 0;
  await watchPull({ changeHost: feed(order), ref: {}, attention: (snapshot, state) => { seen.push(state.unknownReads); state.unknownReads = 99; at += 1; return at === 5 ? { ...waiting(), exit: 0 } : waiting(); }, now: clock.now, sleep: clock.sleep });
  assert.deepEqual(seen, [1, 2, 3, 0, 1]);
});

test("three snapshot errors in a row end with exit 1; a good read in between resets the count", async () => {
  const clock = clockAt();
  const boom = new Error("gh failed");
  const failing = await watchPull({ changeHost: feed([boom]), ref: {}, attention: () => waiting(), now: clock.now, sleep: clock.sleep });
  assert.deepEqual([failing.exit, failing.error], [1, "gh failed"]);
  const resilient = await watchPull({ changeHost: feed([boom, boom, snapshotOf(), boom, boom, snapshotOf()]), ref: {}, attention: (() => { let polls = 0; return () => (polls += 1) >= 2 ? { ...waiting(), exit: 0 } : waiting(); })(), now: clock.now, sleep: clock.sleep });
  assert.equal(resilient.exit, 0);
});

test("a wait is shown in plain words and highlighted only past one business day, with weekends left out", () => {
  const at = (text) => Date.parse(text);
  const dana = [person("dana")];
  assert.equal(waitOf({ since: "2026-12-01T09:00:00.000Z", now: at("2026-12-02T18:00:00.000Z"), who: dana }).text, "waiting 1.4 days on dana");
  assert.equal(waitOf({ since: "2026-12-01T09:00:00.000Z", now: at("2026-12-02T18:00:00.000Z"), who: dana }).highlight, true);
  const weekend = waitOf({ since: "2026-12-04T18:00:00.000Z", now: at("2026-12-07T09:00:00.000Z"), who: dana });
  assert.equal(weekend.text, "waiting 2.6 days on dana");
  assert.equal(weekend.highlight, false);
  assert.equal(waitOf({ since: "2026-12-01T09:00:00.000Z", now: at("2026-12-01T09:30:00.000Z"), who: dana }).text, "waiting 30 minutes on dana");
  assert.equal(waitOf({ since: "2026-12-01T09:00:00.000Z", now: at("2026-12-01T13:00:00.000Z"), who: [dana[0], person("kim")] }).text, "waiting 4.0 hours on dana, kim");
  assert.equal(businessDays(at("2026-12-05T00:00:00.000Z"), at("2026-12-06T23:00:00.000Z")), 0);
});

const redCheck = { name: "test", required: true, state: "completed", result: "failure", attempt: 1, failureClass: null };
const danaApproved = reviewRow(person("dana"), "approved");
const SEED_STATES = {
  ci_running: () => snapshotOf({ mergeState: "unknown", reviews: [danaApproved] }),
  review_pending: () => snapshotOf({ requested: [requestedRow(person("dana"))] }),
  all_green: () => snapshotOf({ reviews: [danaApproved] }),
  queued: () => snapshotOf({ queue: { state: "queued" } }),
  merged: () => snapshotOf({ queue: { state: "merged" } }),
  closed: () => snapshotOf({ queue: { state: "closed" } }),
  round_cap_ci: () => snapshotOf({ ci: { state: "completed", result: "failure" }, checks: [redCheck], history: { ciRedHeads: ["h1", "h2", "h3"], reviewRedHeads: [] } }),
};

test("every seed event is what the real attention and the line builder make from a snapshot of that state", () => {
  const reviewers = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
  const policy = { timeout_min: 15, round_cap: { ci: 2, review: 3 } };
  assert.deepEqual(seed.map((line) => line.reason).sort(), Object.keys(SEED_STATES).sort());
  for (const line of seed) {
    const snapshot = SEED_STATES[line.reason]();
    const result = attention({ snapshot, reviewers, policy, authority: "ask", lease: null, now: Date.parse(line.ts), pollState: { unknownReads: 0 } });
    assert.deepEqual(lineOf(snapshot, result, line.ts), line, line.reason);
  }
});
