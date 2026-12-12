import assert from "node:assert/strict";
import { test } from "node:test";
import { IGNORED, NO_REVIEWS, runRequestReviews } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/run.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { SETTINGS, askedRow, bot, botEntry, entryOf, person, requestedRow, snapshotOf, teamEntry, teamOf } from "./lib/snapshots.mjs";

function world({ before, after = before, readings, onWrite = () => ({}) }) {
  const provider = createFakeProvider({ snapshots: { "github.com/o/r#7": before } });
  const log = { writes: [], slept: [], refs: [] };
  let reads = 0;
  provider.changeHost.snapshot = async () => {
    const found = readings?.[reads] ?? (log.writes.length > 0 ? after : before);
    reads += 1;
    return typeof found === "function" ? found(log) : found;
  };
  provider.changeHost.requestReviews = async (ref, wanted) => {
    log.writes.push(wanted);
    log.refs.push(ref);
    return onWrite(wanted, log);
  };
  const sleep = async (ms) => log.slept.push(ms);
  return { provider, log, sleep, ref: { id: "github.com/o/r#7" } };
}

const run = (w, extra = {}) => runRequestReviews({ changeHost: w.provider.changeHost, ref: w.ref, reviewers: [entryOf("dana")], settings: SETTINGS, sleep: w.sleep, ...extra });
const CODEOWNERS = { review: { codeowners: ["owen"] } };

test("a request on a draft without --ready asks nobody and writes nothing", async () => {
  const w = world({ before: snapshotOf({ draft: true }) });
  const result = await run(w);
  assert.deepEqual([result.exit, w.log.writes.length], [0, 0]);
});

test("--ready marks the pull request ready before any request, then waits the settle time and requests the gap", async () => {
  const ready = snapshotOf({ draft: true, ...CODEOWNERS });
  const w = world({ before: ready, readings: [ready, snapshotOf(CODEOWNERS), snapshotOf({ requested: [requestedRow(person("dana"))], ...CODEOWNERS })] });
  const result = await run(w, { ready: true });
  assert.equal(w.log.writes[0].ready, true);
  assert.deepEqual(w.log.writes[0].userLogins, []);
  assert.deepEqual(w.log.writes[1].userLogins, ["dana"]);
  assert.equal(w.log.writes[1].ready, undefined);
  assert.deepEqual(w.log.slept, [20000]);
  assert.equal(result.exit, 0);
});

test("a code owner that arrives 1 s after ready is seen by the one observation after the wait and is not requested again", async () => {
  const readied = { codeowners: ["owen"], readyAt: "2026-12-01T09:00:00.000Z" };
  const early = snapshotOf({ review: readied });
  const late = snapshotOf({ requested: [requestedRow(person("owen"))], review: readied });
  const w = world({ before: early, readings: [early, (log) => (log.slept.length > 0 ? late : early)], onWrite: () => ({}) });
  const result = await runRequestReviews({ changeHost: w.provider.changeHost, ref: w.ref, reviewers: [entryOf("owen")], settings: SETTINGS, sleep: async (ms) => w.log.slept.push(ms), now: () => Date.parse("2026-12-01T09:00:01.000Z") });
  assert.deepEqual(w.log.slept, [19000]);
  assert.equal(w.log.writes.length, 0);
  assert.equal(result.lines.at(-1), "nothing to request");
});

test("no native source means no settle wait", async () => {
  const w = world({ before: snapshotOf({ draft: true }), after: snapshotOf() });
  await run(w, { ready: true });
  assert.deepEqual(w.log.slept, []);
});

test("every gap request carries union true, so dropping union fails here", async () => {
  const w = world({ before: snapshotOf(), after: snapshotOf({ requested: [requestedRow(person("dana"))] }) });
  await run(w);
  assert.equal(w.log.writes.length, 1);
  assert.equal(w.log.writes[0].union, true);
});

test("a dry run prints the planned request and makes no write call", async () => {
  const w = world({ before: snapshotOf() });
  const result = await run(w, { dryRun: true });
  assert.equal(w.log.writes.length, 0);
  assert.match(result.lines.join("\n"), /dry run: would request dana/);
});

test("a name that GitHub drops silently prints request-ignored and exits 1", async () => {
  const w = world({ before: snapshotOf(), after: snapshotOf() });
  const result = await run(w);
  assert.equal(result.exit, 1);
  assert.ok(result.lines.includes(`${IGNORED}: dana`));
});

test("a team that GitHub swapped for members is not reported as ignored", async () => {
  const w = world({ before: snapshotOf(), after: snapshotOf({ review: { asked: [askedRow("team", "team-acme/web", "acme/web")] } }) });
  const result = await run(w, { reviewers: [teamEntry("acme/web")] });
  assert.equal(result.exit, 0);
});

test("a request is found again by kind and lower-case name, so a bot, a team and a person that GitHub recorded in another letter case are not ignored", async () => {
  const after = snapshotOf({ requested: [requestedRow(bot("Copilot-Pull-Request-Reviewer")), requestedRow(person("Dana"))], review: { requestedTeams: [teamOf("Acme/Web")] } });
  const w = world({ before: snapshotOf(), after });
  const reviewers = [botEntry("copilot-pull-request-reviewer"), entryOf("dana"), teamEntry("acme/web")];
  const result = await run(w, { reviewers });
  assert.deepEqual([result.exit, result.lines.some((line) => line.startsWith(IGNORED))], [0, false]);
});

test("a person who has the login of a wanted bot does not stand for the bot", async () => {
  const w = world({ before: snapshotOf(), after: snapshotOf({ requested: [requestedRow(person("review-bot[bot]"))] }) });
  const result = await run(w, { reviewers: [botEntry("review-bot")] });
  assert.deepEqual([result.exit, result.lines.includes(`${IGNORED}: review-bot[bot]`)], [1, true]);
});

test("a plan-gated 403 answered as unavailable does not fail the command", async () => {
  const w = world({ before: snapshotOf(), onWrite: () => ({ unavailable: true, reason: "the plan of this repository does not allow this request" }) });
  const result = await run(w);
  assert.equal(result.exit, 0);
  assert.match(result.lines.at(-1), /^unavailable:/);
});

test("below write access nothing is written and the line says native only", async () => {
  const w = world({ before: snapshotOf({ viewerPermission: "read" }) });
  const result = await run(w);
  assert.deepEqual([w.log.writes.length, result.lines.includes("native only")], [0, true]);
});

test("a profile with no change host reads and writes nothing", async () => {
  const provider = createFakeProvider({ offers: { changeHost: false, workItems: true } });
  const result = await runRequestReviews({ changeHost: provider.changeHost, ref: {}, reviewers: [], settings: SETTINGS, sleep: async () => {} });
  assert.deepEqual([result.exit, result.lines, provider.calls.length], [0, [NO_REVIEWS], 0]);
});

test("a re-request from planRerequests joins the gap in the one requestReviews call, and the author is still dropped", async () => {
  const w = world({ before: snapshotOf(), after: snapshotOf({ requested: [requestedRow(person("dana")), requestedRow(person("kim"))] }) });
  const planRerequests = () => ({ userLogins: ["kim", "octo"], botLogins: [], teamSlugs: [] });
  await run(w, { planRerequests });
  assert.equal(w.log.writes.length, 1);
  assert.deepEqual(w.log.writes[0].userLogins, ["dana", "kim"]);
});

test("the node id that the snapshot carries rides on the ref of the ready request and of the gap request", async () => {
  const ready = snapshotOf({ draft: true });
  const w = world({ before: ready, readings: [ready, snapshotOf(), snapshotOf({ requested: [requestedRow(person("dana"))] })] });
  await run(w, { ready: true });
  assert.deepEqual(w.log.refs.map((ref) => ref.nodeId), ["PR_1", "PR_1"]);
  assert.equal(w.log.refs[0].id, "github.com/o/r#7");
});
