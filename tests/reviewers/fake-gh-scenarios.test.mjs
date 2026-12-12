import assert from "node:assert/strict";
import { test } from "node:test";
import { runRequestReviews } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/run.mjs";
import { REF, USERS, reviewWorld } from "./lib/fake-gh-review.mjs";
import { SETTINGS, botEntry, entryOf, teamEntry } from "./lib/snapshots.mjs";

const go = (w, reviewers, extra = {}) => runRequestReviews({ changeHost: w.changeHost, ref: REF, reviewers, settings: SETTINGS, sleep: w.advance, now: w.now, ...extra });
const logins = (w) => w.pullNow().requested.map((row) => row.login);
const OWEN = { kind: "User", id: "id-owen", login: "owen" };

test("a code owner that arrives 1 s after ready stays requested: the gap is added with union, and a drop of union wipes the code owner", async (t) => {
  const w = reviewWorld(t, { pull: { draft: true, native: [OWEN] }, host: { codeowners: ["owen"] } });
  const result = await go(w, [entryOf("dana")], { ready: true });
  assert.equal(result.exit, 0);
  assert.deepEqual(logins(w), ["owen", "dana"]);
  assert.equal(w.mutations().length, 1);
  assert.equal(w.mutations()[0].graphql.variables.input.union, true);
});

test("a team that GitHub swaps for its members is asked once: the second run makes no request", async (t) => {
  const teams = { "acme/leads": { id: "team-acme/leads", swap: true, members: ["dana", "kim"] } };
  const w = reviewWorld(t, { teams });
  const first = await go(w, [teamEntry("acme/leads")]);
  assert.equal(first.exit, 0);
  assert.deepEqual(logins(w), ["dana", "kim"]);
  const again = await go(w, [teamEntry("acme/leads")]);
  assert.equal(w.mutations().length, 1);
  assert.equal(again.lines.at(-1), "nothing to request");
});

test("a team that stays a team is requested by slug and never expanded", async (t) => {
  const teams = { "acme/leads": { id: "team-acme/leads", swap: false, members: ["dana"] } };
  const w = reviewWorld(t, { teams });
  const result = await go(w, [teamEntry("acme/leads")]);
  assert.deepEqual([result.exit, result.lines], [0, ["requested acme/leads"]]);
  assert.deepEqual(w.pullNow().requested.map((row) => [row.kind, row.slug, row.organization]), [["Team", "leads", "acme"]]);
});

test("with the native Copilot rule on, the bot is not requested and no call is made", async (t) => {
  const w = reviewWorld(t, { host: { rules: ["copilot_code_review"] } });
  const result = await go(w, [botEntry("copilot-pull-request-reviewer")]);
  assert.deepEqual([result.exit, w.mutations().length, logins(w)], [0, 0, []]);
});

test("the same bot is requested when the native rule is off", async (t) => {
  const w = reviewWorld(t);
  const result = await go(w, [botEntry("copilot-pull-request-reviewer")]);
  assert.equal(result.exit, 0);
  assert.deepEqual(logins(w), ["copilot-pull-request-reviewer[bot]"]);
  assert.deepEqual(w.pullNow().requested.map((row) => row.nodeLogin), ["copilot-pull-request-reviewer"]);
});

test("an assignee-only repo: a fallback reviewer is skipped while a non-author assignee is there and asked when only the author is", async (t) => {
  const asa = { id: "id-asa", login: "asa", kind: "human", association: "member", writeAccess: true };
  const present = reviewWorld(t, { host: { assignees: [asa] } });
  await go(present, [entryOf("dana", { when: "fallback" })]);
  assert.equal(present.mutations().length, 0);
  const alone = reviewWorld(t);
  await go(alone, [entryOf("dana", { when: "fallback" })]);
  assert.deepEqual(logins(alone), ["dana"]);
});

test("a plan-gated 403 reads as unavailable, exits 0 and leaves the request list as it was", async (t) => {
  const w = reviewWorld(t);
  w.fake.inject({ kind: "status", status: 403, body: { message: "Upgrade your plan to request reviews on this repository." }, when: { pathPattern: "graphql" }, times: 1 });
  const result = await go(w, [entryOf("dana")]);
  assert.equal(result.exit, 0);
  assert.match(result.lines.at(-1), /^unavailable: /);
  assert.deepEqual(logins(w), []);
});

test("any other 403 is an error that the command can report, and nothing is written", async (t) => {
  const w = reviewWorld(t);
  w.fake.inject({ kind: "status", status: 403, body: { message: "Resource not accessible by personal access token" }, when: { pathPattern: "graphql" }, times: 1 });
  await assert.rejects(go(w, [entryOf("dana")]), (error) => error.state === "unreadable");
  assert.deepEqual(logins(w), []);
});

test("a request on a draft makes no call, and without write access the line says native only", async (t) => {
  const draft = reviewWorld(t, { pull: { draft: true } });
  const waiting = await go(draft, [entryOf("dana")]);
  assert.deepEqual([waiting.exit, draft.fake.calls().length], [0, 0]);
  const readOnly = reviewWorld(t, { host: { viewerPermission: "read" } });
  const result = await go(readOnly, [entryOf("dana")]);
  assert.deepEqual([result.lines.includes("native only"), readOnly.fake.calls().length], [true, 0]);
});

test("a login that GitHub drops silently is read back as request-ignored with exit 1", async (t) => {
  const w = reviewWorld(t, { users: { ...USERS, ghosty: undefined } });
  const result = await go(w, [entryOf("ghosty")]);
  assert.equal(result.exit, 1);
  assert.ok(result.lines.includes("request-ignored: ghosty"));
});
