import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as request from "../../plugins/calmer/skills/calmer/scripts/commands/pr-request-reviews.mjs";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seedOverride } from "../outcomes/lib/seed-override.mjs";
import { reviewInputsOf } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/context.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { bot, person, requestedRow, reviewRow, snapshotOf } from "./lib/snapshots.mjs";

const SKILL = join(import.meta.dirname, "..", "..", "plugins", "calmer", "skills", "calmer");
const sinks = loadSinks(join(SKILL, "assets", "sinks"));
const masker = { mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) };
const identity = { host: "github.com", owner: "o", repo: "r" };
const PR = "github.com/o/r#7";
const AT = "2026-12-01T09:00:00.000Z";
const gateBot = { robot: { kind: "bot", who: "reviewer[bot]", id: "id-reviewer", when: "always", rules: { mode: "gate" } } };

function homeOf(t) {
  const dir = mkdtempSync(join(tmpdir(), "review-overrides-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { home: dir, atomic: createFsAtomic({ sinks, masker }) };
}

const logged = (store, pr, thread) => seedOverride({ ...store, pr, thread, who: "octo", at: AT });

const topThread = (id) => ({ id, author: bot("reviewer"), resolved: false, outdated: false, lastAuthor: person("octo", { association: "owner" }), commenters: [bot("reviewer")], severity: "top" });

function ctxOf(store, snapshot, extra = {}) {
  const provider = createFakeProvider();
  const asked = [];
  provider.changeHost.snapshot = async () => snapshot;
  provider.changeHost.requestReviews = async (ref, wanted) => { asked.push(wanted); return {}; };
  const output = [];
  const runtime = { config: (key) => ({ "review.reviewers": gateBot })[key], ...store };
  return { ctx: { changeHost: provider.changeHost, identity, runtime, sleep: async () => {}, random: () => 0.5, now: () => Date.parse("2026-12-01T09:25:00.000Z"), output: { line: async (text) => output.push(text) }, ...extra }, asked, output };
}

test("the review inputs hand attention the overrides logged for the pull request under watch and for no other", async (t) => {
  const store = homeOf(t);
  await logged(store, PR, "T2");
  await logged(store, PR, "T1");
  await logged(store, "github.com/o/r#8", "T9");
  const inputs = reviewInputsOf(() => undefined, { runtime: store });
  assert.deepEqual(inputs.policyFor(PR).overrides, ["T1", "T2"]);
  assert.deepEqual(inputs.policyFor("github.com/o/r#5").overrides, []);
  assert.equal(inputs.policy.overrides, undefined);
});

test("overrides that an injected policy already names stay, joined by the logged ones without a repeat", async (t) => {
  const store = homeOf(t);
  await logged(store, PR, "T1");
  const inputs = reviewInputsOf(() => undefined, { runtime: store, policy: { round_cap: { ci: 1, review: 1 }, overrides: ["T1", "T0"] } });
  assert.deepEqual(inputs.policyFor(PR).overrides, ["T0", "T1"]);
  assert.deepEqual(inputs.policyFor(PR).round_cap, { ci: 1, review: 1 });
});

test("a runtime with no home or no atomic store reads no overrides, even when a log exists in its home", async (t) => {
  const store = homeOf(t);
  await logged(store, PR, "T1");
  const overridesOf = (runtime) => {
    try {
      return reviewInputsOf(() => undefined, { runtime }).policyFor(PR).overrides;
    } catch (error) {
      return error.message;
    }
  };
  assert.deepEqual(overridesOf({}), []);
  assert.deepEqual(overridesOf({ home: store.home }), []);
});

const gateRed = () => snapshotOf({ reviews: [reviewRow(bot("reviewer"), "commented")], threads: [topThread("T1")] });

test("pr watch: an open top-severity gate thread blocks until the user logs an override for it, which the next read honours", async (t) => {
  const store = homeOf(t);
  const before = ctxOf(store, gateRed());
  const blocked = await watch.run(["7", "--events", "--bounded", "5"], before.ctx);
  assert.notEqual(JSON.parse(before.output[0]).event, "ready");
  assert.equal(blocked.exit, 3);
  await logged(store, PR, "T1");
  const after = ctxOf(store, gateRed());
  const cleared = await watch.run(["7", "--events", "--bounded", "5"], after.ctx);
  assert.equal(JSON.parse(after.output[0]).event, "ready");
  assert.equal(cleared.exit, 4);
});

test("pr watch: an override logged for another pull request does not clear the thread", async (t) => {
  const store = homeOf(t);
  await logged(store, "github.com/o/r#8", "T1");
  const world = ctxOf(store, gateRed());
  const result = await watch.run(["7", "--events", "--bounded", "5"], world.ctx);
  assert.notEqual(JSON.parse(world.output[0]).event, "ready");
  assert.equal(result.exit, 3);
});

test("pr request-reviews: a gate bot whose thread the user overrode and that stayed silent is asked again, and is not without the override", async (t) => {
  const store = homeOf(t);
  const silent = snapshotOf({ requested: [requestedRow(bot("reviewer"))], threads: [topThread("T1")], decision: "review_required", mergeState: "blocked" });
  const before = ctxOf(store, silent);
  assert.equal((await request.run(["7"], before.ctx)).exit, 0);
  assert.equal(before.asked.length, 0);
  await logged(store, PR, "T1");
  const after = ctxOf(store, silent);
  assert.equal((await request.run(["7"], after.ctx)).exit, 0);
  assert.deepEqual(after.asked.map((wanted) => wanted.botLogins), [["reviewer[bot]"]]);
});
