import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSnapshot } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { DRAFT_NOTE, NATIVE_ONLY, humanRequirementMet, planRequests } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/plan.mjs";
import { OLD, SETTINGS, askedRow, bot, botEntry, entryOf, person, requestedRow, reviewRow, snapshotOf, teamEntry, teamOf } from "./lib/snapshots.mjs";

const plan = (reviewers, snapshot = snapshotOf(), settings = SETTINGS) => planRequests({ snapshot, reviewers, settings });
const dana = person("dana");

test("the snapshot builder of these tests still satisfies the frozen snapshot contract", () => {
  assert.deepEqual(checkSnapshot(snapshotOf()), []);
});

test("a repo layer that names a lead with when always puts that person in the request, and union is always true", () => {
  const found = plan([entryOf("dana")]);
  assert.deepEqual(found.userLogins, ["dana"]);
  assert.equal(found.union, true);
});

test("nobody is requested on a draft with draft_first wait; warn goes on with a note; none goes on", () => {
  const draft = snapshotOf({ draft: true });
  const waiting = plan([entryOf("dana")], draft);
  assert.deepEqual([waiting.userLogins, waiting.stop, waiting.notes], [[], "draft", [DRAFT_NOTE]]);
  assert.deepEqual(plan([entryOf("dana")], draft, { ...SETTINGS, draftFirst: "warn" }).userLogins, ["dana"]);
  assert.equal(plan([entryOf("dana")], draft, { ...SETTINGS, draftFirst: "warn" }).notes.length, 1);
  assert.deepEqual(plan([entryOf("dana")], draft, { ...SETTINGS, draftFirst: "none" }).userLogins, ["dana"]);
});

test("below write access nothing is requested and the note says native only", () => {
  const found = plan([entryOf("dana")], snapshotOf({ viewerPermission: "read" }));
  assert.deepEqual([found.userLogins, found.stop, found.notes], [[], "native-only", [NATIVE_ONLY]]);
});

test("the author, someone already asked and someone who reviewed this head are never asked; a review of an older head does not stop a request", () => {
  const author = snapshotOf().author;
  const snapshot = snapshotOf({
    requested: [requestedRow(person("kim"))],
    reviews: [reviewRow(person("eli"), "approved"), reviewRow(dana, "changes_requested", OLD)],
  });
  const found = plan([entryOf("octo", { id: author.id }), entryOf("kim"), entryOf("eli"), entryOf("dana")], snapshot);
  assert.deepEqual(found.userLogins, ["dana"]);
  assert.equal(found.skipped.length, 3);
});

test("a code owner that GitHub requested after ready is not requested again, and a team swapped for members gets no second request", () => {
  const owner = person("owen");
  const swapped = snapshotOf({ requested: [requestedRow(owner), requestedRow(person("kim"))], review: { asked: [askedRow("team", "team-acme/web", "acme/web")] } });
  const found = plan([entryOf("owen"), teamEntry("acme/web")], swapped);
  assert.deepEqual([found.userLogins, found.teamSlugs], [[], []]);
});

test("a fallback reviewer is skipped when a code owner, a team or a non-author assignee is present, and asked when nobody is", () => {
  const fallback = [entryOf("dana", { when: "fallback" })];
  assert.deepEqual(plan(fallback, snapshotOf({ requested: [requestedRow(person("owen"))] })).userLogins, []);
  assert.deepEqual(plan(fallback, snapshotOf({ review: { requestedTeams: [teamOf("acme/web")] } })).userLogins, []);
  assert.deepEqual(plan(fallback, snapshotOf({ review: { assignees: [person("asa")] } })).userLogins, []);
  assert.deepEqual(plan(fallback, snapshotOf({ review: { assignees: [snapshotOf().author] } })).userLogins, ["dana"]);
  assert.deepEqual(plan(fallback, snapshotOf({ requested: [requestedRow(bot("review-bot"))] })).userLogins, ["dana"]);
  assert.deepEqual(plan([...fallback, entryOf("kim")]).userLogins, ["kim"]);
});

test("a paths rule asks only when a changed file matches, and an incomplete file list never matches by guess", () => {
  const docs = [entryOf("dana", { when: { paths: ["docs/**"] } })];
  assert.deepEqual(plan(docs, snapshotOf({ review: { paths: ["src/a.js"] } })).userLogins, []);
  assert.deepEqual(plan(docs, snapshotOf({ review: { paths: ["src/a.js", "docs/x.md"] } })).userLogins, ["dana"]);
  const incomplete = plan(docs, snapshotOf({ review: { paths: [], pathsComplete: false } }));
  assert.deepEqual(incomplete.userLogins, []);
  assert.match(incomplete.skipped[0].why, /incomplete/);
});

test("people go before teams within the 15 pending requests: with 14 pending, the person is requested and the team is dropped", () => {
  const pending = Array.from({ length: 13 }, (_, at) => requestedRow(person(`p${at}`)));
  const snapshot = snapshotOf({ requested: pending, review: { requestedTeams: [teamOf("acme/old")] } });
  const found = plan([teamEntry("acme/leads"), entryOf("dana")], snapshot);
  assert.deepEqual([found.userLogins, found.teamSlugs], [["dana"], []]);
  assert.match(found.skipped[0].why, /15 pending requests/);
  const full = plan([entryOf("dana")], snapshotOf({ requested: Array.from({ length: 15 }, (_, at) => requestedRow(person(`p${at}`))) }));
  assert.deepEqual(full.userLogins, []);
});

test("a team that the snapshot lists as a requested row and as a requested team counts once toward the 15 pending requests", () => {
  const team = { id: "team-acme/old", login: "acme/old", kind: "unknown", association: "none", writeAccess: false };
  const pending = [...Array.from({ length: 13 }, (_, at) => requestedRow(person(`p${at}`))), requestedRow(team)];
  const snapshot = snapshotOf({ requested: pending, review: { requestedTeams: [teamOf("acme/old")] } });
  assert.deepEqual(plan([entryOf("dana")], snapshot).userLogins, ["dana"]);
});

test("teams are asked by slug and never expanded, bots go in botLogins, and one reviewer named twice is asked once", () => {
  const found = plan([teamEntry("acme/leads"), botEntry("review-bot"), entryOf("dana"), entryOf("dana2", { id: "id-dana", who: "dana" })]);
  assert.deepEqual([found.userLogins, found.botLogins, found.teamSlugs], [["dana"], ["review-bot[bot]"], ["acme/leads"]]);
});

test("a native Copilot rule means no request for that bot, and the same bot is requested when the rule is off", () => {
  const copilot = botEntry("copilot-pull-request-reviewer");
  assert.deepEqual(plan([copilot], snapshotOf({ review: { rules: ["copilot_code_review"] } })).botLogins, []);
  assert.deepEqual(plan([copilot], snapshotOf({ review: { rules: [] } })).botLogins, ["copilot-pull-request-reviewer[bot]"]);
});

test("an entry with no id is skipped with the line that names the step; a bot is not the human requirement and a team is", () => {
  const nameless = plan([entryOf("dana", { id: null, available: false })]);
  assert.deepEqual(nameless.userLogins, []);
  assert.match(nameless.skipped[0].why, /unavailable: run calmer init/);
  assert.equal(humanRequirementMet(snapshotOf({ requested: [requestedRow(bot("review-bot"))] })), false);
  assert.equal(humanRequirementMet(snapshotOf({ requested: [requestedRow(dana)] })), true);
  assert.equal(humanRequirementMet(snapshotOf({ review: { requestedTeams: [teamOf("acme/web")] } })), true);
  assert.equal(humanRequirementMet(snapshotOf({ requested: [requestedRow(snapshotOf().author)] })), false);
});
