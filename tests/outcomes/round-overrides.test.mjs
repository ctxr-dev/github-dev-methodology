import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { withLoggedOverrides } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/override.mjs";
import { roundFacts } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/round-facts.mjs";
import { NOW_MS, PULL, roundWorld } from "./lib/round-world.mjs";
import { seedOverride } from "./lib/seed-override.mjs";
import { PEOPLE, REVIEWERS, SCRIPTS, baseSnapshot } from "./lib/world.mjs";

const sinks = loadSinks(join(SCRIPTS, "..", "assets", "sinks"));
const masker = { mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) };
const PR = "github.com/o/r#" + PULL;
const AT = "2026-12-01T09:00:00.000Z";
const gate = { "review-bot": REVIEWERS["bot-gate"] };

const botThread = (id) => ({ id, author: PEOPLE.bot, resolved: false, outdated: false, lastAuthor: PEOPLE.octo, commenters: [PEOPLE.bot, PEOPLE.octo], severity: "top" });
const silentGate = (extra = {}) => ({ requested: [{ who: PEOPLE.bot, at: "2026-12-01T09:01:00.000Z" }], threads: [botThread("T9")], ...extra });

function gateWorld(t) {
  const world = roundWorld(t);
  Object.assign(world.snapshot, { reviews: [], ...silentGate() });
  world.ctx.reviewers = gate;
  return world;
}

const logged = (world, pr, thread) => seedOverride({ atomic: createFsAtomic({ sinks, masker }), home: world.home, pr, thread, who: "octo", at: AT });
const stepsOf = async (world) => (await run([String(PULL), "--replies", world.repliesFile([])], world.ctx)).data.steps;

test("roundFacts reads the overrides of the policy: a gate bot whose open thread was overridden and that stayed silent is asked again, and is not without them", () => {
  const input = { snapshot: { ...baseSnapshot(), ...silentGate() }, repo: "github.com/o/r", pull: 12, composed: [], runs: [], reviewers: gate, now: NOW_MS - 36 * 60 * 1000, resolvePersonThreads: false };
  const policy = { timeout_min: 15, round_cap: { ci: 2, review: 3 } };
  assert.deepEqual(roundFacts({ ...input, policy }).plan.botLogins, []);
  assert.deepEqual(roundFacts({ ...input, policy: { ...policy, overrides: ["T9"] } }).plan.botLogins, ["reviewer[bot]"]);
});

test("withLoggedOverrides joins the logged overrides of one pull request to the ones a policy names, sorted and without a repeat", async (t) => {
  const world = roundWorld(t);
  await logged(world, PR, "T2");
  await logged(world, PR, "T1");
  await logged(world, "github.com/o/r#99", "T9");
  const atomic = createFsAtomic({ sinks, masker });
  const policy = { round_cap: { ci: 1, review: 1 }, overrides: ["T1", "T0"] };
  assert.deepEqual(withLoggedOverrides(policy, { atomic, home: world.home, pr: PR }), { round_cap: { ci: 1, review: 1 }, overrides: ["T0", "T1", "T2"] });
  assert.deepEqual(withLoggedOverrides({}, { atomic, home: world.home, pr: "github.com/o/r#5" }).overrides, []);
});

test("pr round: a gate thread the user overrode counts as cleared in the preview, so the silent bot is asked again", async (t) => {
  const world = gateWorld(t);
  assert.equal((await stepsOf(world)).includes("re-request reviewer[bot]"), false);
  await logged(world, PR, "T9");
  assert.equal((await stepsOf(world)).includes("re-request reviewer[bot]"), true);
});

test("pr round: an override logged for another pull request leaves the thread open", async (t) => {
  const world = gateWorld(t);
  await logged(world, "github.com/o/r#99", "T9");
  assert.equal((await stepsOf(world)).includes("re-request reviewer[bot]"), false);
});

test("pr round --apply reads the log again, so an override logged after the preview changes the facts and the apply asks for a new preview", async (t) => {
  const world = gateWorld(t);
  const shown = await run([String(PULL), "--replies", world.repliesFile([])], world.ctx);
  await logged(world, PR, "T9");
  const applied = await run([String(PULL), "--apply", shown.data.previewId], world.ctx);
  assert.equal(applied.exit, 1);
  assert.match(applied.lines[0], /the pull request changed since the preview/);
});
