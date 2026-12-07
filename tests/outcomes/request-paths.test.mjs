import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { computeOutcomes } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { planRerequests } from "../../plugins/calmer/skills/calmer/scripts/core/round.mjs";
import { runRequestReviews } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/run.mjs";
import { settingsOf } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/settings.mjs";
import { PEOPLE, POLICY, REPO_ROOT, REVIEWERS, SCRIPTS } from "./lib/world.mjs";
import { NOW_MS, PULL, roundWorld } from "./lib/round-world.mjs";

const GROUPS = ["userLogins", "botLogins", "teamSlugs"];
const isAsk = (call) => call.name === "changeHost.requestReviews";
const groupsOf = (wanted) => Object.fromEntries(GROUPS.map((group) => [group, wanted[group]]));

async function askedByPrRound(t) {
  const world = roundWorld(t);
  const replies = [
    { thread: "T1", kind: "fixed", line: "Moved the null check before the loop, see {commit " + world.first + "}" },
    { thread: "T2", kind: "not_changed", line: "The current order is needed because the cache is filled first" },
  ];
  const shown = await run([String(PULL), "--replies", world.repliesFile(replies)], world.ctx);
  const sent = await run([String(PULL), "--apply", shown.data.previewId], world.ctx);
  return { exit: sent.exit, asks: world.provider.calls.filter(isAsk) };
}

async function askedByRequestReviews(t) {
  const world = roundWorld(t);
  const settled = { ...world.snapshot, threads: world.snapshot.threads.map((thread) => ({ ...thread, resolved: true })) };
  const reviewers = { dana: REVIEWERS.dana };
  let asked = false;
  const changeHost = {
    ...world.changeHost,
    snapshot: async () => (asked ? { ...settled, requested: [{ who: PEOPLE.dana, at: "2026-12-01T09:30:00.000Z" }] } : settled),
    requestReviews: async (ref, wanted) => {
      asked = true;
      return world.changeHost.requestReviews(ref, wanted);
    },
  };
  const found = await runRequestReviews({
    changeHost, ref: { id: settled.id }, reviewers: [], settings: settingsOf(), sleep: async () => {}, now: () => NOW_MS,
    outcomesOf: (snapshot) => computeOutcomes({ snapshot, reviewers, policy: POLICY, now: NOW_MS }),
    planRerequests: (snapshot, outcomes) => planRerequests(snapshot, outcomes, { ...POLICY, reviewers }),
  });
  return { exit: found.exit, asks: world.provider.calls.filter(isAsk) };
}

test("pr request-reviews asks a stale reviewer through the shared planner and changeHost.requestReviews", async (t) => {
  const found = await askedByRequestReviews(t);
  assert.equal(found.exit, 0);
  assert.equal(found.asks.length, 1);
  assert.deepEqual(groupsOf(found.asks[0].args[1]), { userLogins: ["dana"], botLogins: [], teamSlugs: [] });
});

test("pr round --apply asks the same reviewer through the same function", async (t) => {
  const found = await askedByPrRound(t);
  assert.equal(found.exit, 0);
  assert.equal(found.asks.length, 1);
  assert.deepEqual(groupsOf(found.asks[0].args[1]), { userLogins: ["dana"], botLogins: [], teamSlugs: [] });
});

test("both paths ask the same set, and a spent review budget empties the shared plan", async (t) => {
  const byRequest = await askedByRequestReviews(t);
  const byRound = await askedByPrRound(t);
  assert.deepEqual(groupsOf(byRequest.asks[0].args[1]), groupsOf(byRound.asks[0].args[1]));
  const world = roundWorld(t);
  const spent = { ...world.snapshot, history: { reviewRedHeads: ["h1", "h2", "h3", "h4"] }, threads: world.snapshot.threads.map((thread) => ({ ...thread, resolved: true })) };
  const outcomes = computeOutcomes({ snapshot: spent, reviewers: { dana: REVIEWERS.dana }, policy: POLICY, now: NOW_MS });
  assert.deepEqual(groupsOf(planRerequests(spent, outcomes, { ...POLICY, reviewers: { dana: REVIEWERS.dana } })), { userLogins: [], botLogins: [], teamSlugs: [] });
});

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".mjs") ? [join(dir, entry.name)] : []));

test("no other source in this slice asks for a review", () => {
  const sources = [...files(join(SCRIPTS, "core/outcomes")), join(SCRIPTS, "core/round.mjs"), join(SCRIPTS, "core/attention.mjs"), join(SCRIPTS, "commands/pr-round.mjs"), join(SCRIPTS, "commands/pr-read.mjs")];
  const callers = sources.filter((path) => /\.requestReviews\(/.test(readFileSync(path, "utf8"))).map((path) => relative(REPO_ROOT, path));
  assert.deepEqual(callers, ["plugins/calmer/skills/calmer/scripts/core/outcomes/round-apply.mjs"]);
  const planners = sources.filter((path) => /from "\.\.?\/(?:\.\.\/)?round\.mjs"/.test(readFileSync(path, "utf8"))).map((path) => relative(REPO_ROOT, path));
  assert.deepEqual(planners, ["plugins/calmer/skills/calmer/scripts/core/outcomes/round-facts.mjs"]);
});
