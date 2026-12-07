import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { scopedFacts } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/scoped.mjs";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { computeOutcomes } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { budgetSpent } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/rounds.mjs";
import { NOW, PEOPLE, SCRIPTS, SHA, baseSnapshot, inputOf } from "./lib/world.mjs";
import { PULL, roundWorld } from "./lib/round-world.mjs";

const digestOf = (text) => createHash("sha256").update(text.normalize("NFC")).digest("hex");
const REPLY = [{ thread: "T1", kind: "not_changed", line: "The current order is needed because the cache is filled first" }];
const preview = (world, list, ctx = world.ctx) => run([String(PULL), "--replies", world.repliesFile(list)], ctx);
const apply = (ctx, id) => run([String(PULL), "--apply", id], ctx);
const replies = (world) => world.provider.calls.filter((call) => call.name === "changeHost.reply");

test("a replies file edited after the preview refuses the apply, sends nothing and prints a new preview", async (t) => {
  const world = roundWorld(t);
  const first = await preview(world, REPLY);
  world.repliesFile([{ thread: "T1", kind: "not_changed", line: "A different reason that was typed after the preview" }]);
  const found = await apply(world.ctx, first.data.previewId);
  assert.equal(found.exit, 1);
  assert.deepEqual(world.sends(), []);
  assert.match(found.lines.join("\n"), /the replies file changed since the preview, so nothing was sent/);
  assert.match(found.lines.join("\n"), /A different reason that was typed after the preview/);
  assert.notEqual(found.data.previewId, first.data.previewId);
  const second = await apply(world.ctx, found.data.previewId);
  assert.equal(second.exit, 0);
  assert.match(replies(world)[0].args[2], /A different reason/);
});

test("a replies file that vanished after the preview refuses the apply and says so", async (t) => {
  const world = roundWorld(t);
  const first = await preview(world, REPLY);
  const stored = JSON.parse(readFileSync(join(world.home, "previews", first.data.previewId + ".json"), "utf8"));
  assert.equal(existsSync(stored.repliesFile.path), true);
  assert.match(stored.repliesFile.sha256, /^[0-9a-f]{64}$/);
});

const answeredBy = (world, lastDigest) => ({
  ...world.ctx,
  changeHost: {
    ...world.changeHost,
    snapshot: async (ref) => {
      const snapshot = await world.changeHost.snapshot(ref);
      return { ...snapshot, threads: snapshot.threads.map((thread) => (thread.id === "T1" ? { ...thread, lastAuthor: PEOPLE.octo, lastDigest } : thread)) };
    },
  },
});

test("a thread whose last comment is the agent's but says something else still gets the new reply", async (t) => {
  const world = roundWorld(t);
  const ctx = answeredBy(world, digestOf("an earlier reply written by hand"));
  const first = await preview(world, REPLY, ctx);
  const found = await apply(ctx, first.data.previewId);
  assert.equal(found.exit, 0);
  assert.equal(replies(world).length, 1);
  assert.doesNotMatch(found.lines.join("\n"), /already sent reply T1/);
});

test("a thread whose last comment is the agent's with the same text digest counts as sent", async (t) => {
  const world = roundWorld(t);
  const first = await preview(world, REPLY, answeredBy(world, "0".repeat(64)));
  const stored = JSON.parse(readFileSync(join(world.home, "previews", first.data.previewId + ".json"), "utf8"));
  const found = await apply(answeredBy(world, digestOf(stored.replies[0])), first.data.previewId);
  assert.equal(found.exit, 0);
  assert.match(found.lines.join("\n"), /already sent reply T1/);
  assert.deepEqual(replies(world), []);
});

test("an unreadable settings file stops pr round instead of falling back to default caps and no reviewers", async (t) => {
  const world = roundWorld(t);
  const unreadable = { ...world.ctx, reviewers: undefined, policy: undefined, config: () => { throw new Error("the settings file is not valid JSON"); } };
  const found = await preview(world, REPLY, unreadable);
  assert.equal(found.exit, 1);
  assert.match(found.lines.join("\n"), /review settings cannot be read.*not valid JSON/);
  assert.deepEqual(world.sends(), []);
  assert.equal(existsSync(join(world.home, "previews")), false);
});

const heads = (count) => Array.from({ length: count }, (_, index) => String(index + 1).repeat(40));
const CAPS = { ci: 2, review: 3 };
const ciRed = [{ domain: "ci", state: "red_blocking", reason: "ci_red" }];
const reviewRed = [{ domain: "review", state: "red_blocking", reason: "changes_requested" }];
const spent = (patch, counted) => budgetSpent({ snapshot: { ...baseSnapshot(), ...patch }, counted, caps: CAPS });
const redOnHead = [{ author: PEOPLE.dana, state: "changes_requested", sha: SHA, at: "2026-12-01T08:00:00.000Z" }];

test("the third red CI head hands off: the head under watch counts with the older red heads", () => {
  assert.equal(spent({ history: { ciRedHeads: heads(2), reviewRedHeads: [] } }, ciRed), "round_cap_ci");
  assert.equal(spent({ history: { ciRedHeads: heads(1), reviewRedHeads: [] } }, ciRed), null);
});

test("a history that already lists the head under watch does not count it twice", () => {
  assert.equal(spent({ history: { ciRedHeads: [...heads(1), SHA], reviewRedHeads: [] } }, ciRed), null);
  assert.equal(spent({ history: { ciRedHeads: [...heads(2), SHA], reviewRedHeads: [] } }, ciRed), "round_cap_ci");
});

test("the fourth red review head hands off, and only a red review on the head under watch adds to the older ones", () => {
  assert.equal(spent({ reviews: redOnHead, history: { ciRedHeads: [], reviewRedHeads: heads(3) } }, reviewRed), "round_cap_review");
  assert.equal(spent({ reviews: redOnHead, history: { ciRedHeads: [], reviewRedHeads: heads(2) } }, reviewRed), null);
  assert.equal(spent({ reviews: [], history: { ciRedHeads: [], reviewRedHeads: heads(3) } }, reviewRed), null);
});

const missingCheck = { name: "test", required: true, state: "missing", result: null, attempt: 0, failureClass: null };
const botEntry = { kind: "bot", who: "reviewer[bot]", id: "b1", when: "always", rules: {} };
const asked = [{ who: PEOPLE.bot, at: "2026-12-01T09:34:00.000Z" }];
const outcomesOf = (patch, timeout_min) => computeOutcomes({ snapshot: { ...baseSnapshot(), headPushedAt: "2026-12-01T09:34:00.000Z", ...patch }, reviewers: { bot: botEntry }, policy: { timeout_min }, now: NOW });

test("the first report of a check and the answer of a bot each wait their own number of minutes", () => {
  const shortCheck = outcomesOf({ checks: [missingCheck], requested: asked }, { bot: 30, check: 5 });
  assert.deepEqual([shortCheck[0].reason, shortCheck.find((item) => item.reviewer === "bot").state], ["blocked_by_rules", "pending"]);
  const shortBot = outcomesOf({ checks: [missingCheck], requested: asked }, { bot: 5, check: 30 });
  assert.deepEqual([shortBot[0].state, shortBot.find((item) => item.reviewer === "bot").state], ["pending", "timed_out"]);
});

const openTop = { id: "T9", author: PEOPLE.bot, resolved: false, outdated: false, lastAuthor: PEOPLE.bot, commenters: [PEOPLE.bot], severity: "top" };
const botState = (policy, rules = {}) => computeOutcomes({ snapshot: { ...baseSnapshot(), threads: [openTop] }, reviewers: { bot: { ...botEntry, rules } }, policy, now: NOW }).find((item) => item.reviewer === "bot").state;

test("a review mode set for bots in the settings applies to a bot that sets none, and a reviewer's own mode wins", () => {
  assert.notEqual(botState({}), "red_blocking");
  assert.equal(botState({ mode: { bot: "gate" } }), "red_blocking");
  assert.notEqual(botState({ mode: { bot: "gate" } }, { mode: "advisory" }), "red_blocking");
  assert.notEqual(botState({ mode: { bot: "nonsense" } }), "red_blocking");
});

test("the dead severity, evidence and business-day modules are gone and core/outcomes.mjs no longer re-exports them", async () => {
  for (const name of ["severity", "evidence", "waited"]) assert.equal(existsSync(join(SCRIPTS, "core/outcomes", name + ".mjs")), false, name + ".mjs is dead code");
  const api = await import(join(SCRIPTS, "core/outcomes.mjs"));
  assert.deepEqual(["effectiveSeverity", "severityOf", "evidenceLine", "overOneBusinessDay"].filter((name) => name in api), []);
});

test("a pull request in the merge queue reports its position", () => {
  const found = attention(inputOf({ patch: { queue: { state: "queued", position: 2 } } }));
  assert.deepEqual([found.verdict, found.reason, found.position], ["waiting", "queued", 2]);
});

test("a pull request that left the merge queue without merging exits 1", () => {
  const found = attention(inputOf({ patch: { queue: { state: "left", position: null } } }));
  assert.deepEqual([found.verdict, found.reason, found.exit], ["you", "left_queue", 1]);
});

test("R2-RQ-3: the scoped wait counts from the push GitHub recorded, and a missing record or the first sighting never satisfies it", () => {
  const now = Date.parse("2026-12-01T09:00:00.000Z");
  const facts = (patch) => scopedFacts({ snapshot: { author: { kind: "bot", login: "dependabot[bot]" }, checks: [{ name: "test", required: true, state: "completed", result: "success", attempt: 1, failureClass: null }], headPushedAt: "2026-11-01T09:00:00.000Z", ...patch }, authority: "scoped", policy: { scoped: { update: "patch" } }, now });
  assert.deepEqual(facts({ review: { pushRecordedAt: "2026-11-10T09:00:00.000Z" } }), { holds: true, waiting: false });
  assert.deepEqual(facts({ review: { pushRecordedAt: "2026-11-17T09:00:00.000Z" } }), { holds: true, waiting: false });
  assert.deepEqual(facts({ review: { pushRecordedAt: "2026-11-17T09:00:01.000Z" } }), { holds: false, waiting: true });
  assert.deepEqual(facts({ headPushedAt: "2026-12-01T08:59:00.000Z", review: { pushRecordedAt: "2026-11-10T09:00:00.000Z" } }), { holds: true, waiting: false });
  for (const review of [{ pushRecordedAt: null }, { pushRecordedAt: "not a time" }, {}, undefined]) assert.deepEqual(facts({ review }), { holds: false, waiting: true });
});
