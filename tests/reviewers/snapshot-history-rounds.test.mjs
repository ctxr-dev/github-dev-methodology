import assert from "node:assert/strict";
import { test } from "node:test";
import { SNAPSHOT_QUERY, buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { HEAD, actor, contextOf, rawOf, run } from "./lib/raw.mjs";

const oid = (letter) => letter.repeat(40);
const build = (raw) => buildSnapshot(raw, contextOf());
const failing = (name, isRequired) => run(name, { conclusion: "FAILURE", isRequired });
const status = (context, state, isRequired) => ({ __typename: "StatusContext", context, state, isRequired });
const rolled = (letter, state, contexts) => ({ oid: oid(letter), statusCheckRollup: { state, ...(contexts === undefined ? {} : { contexts: { pageInfo: { hasNextPage: false }, nodes: contexts } }) } });
const recentOf = (...commits) => ({ nodes: commits.map((commit) => ({ commit })) });
const forcePush = (beforeCommit) => ({ __typename: "HeadRefForcePushedEvent", createdAt: "2026-12-01T09:00:00Z", afterCommit: { oid: HEAD }, beforeCommit });
const review = (login, type, association, state, letter) => ({ state, submittedAt: "2026-12-01T09:10:00.000Z", authorAssociation: association, author: actor(login, type), commit: { oid: oid(letter) } });

test("the query reads the checks of the recent commits and of a replaced head with their required flag", () => {
  assert.match(SNAPSHOT_QUERY, /recent: commits\(last: 20\) \{ nodes \{ commit \{ oid statusCheckRollup \{ state contexts\(first: 100\) \{ pageInfo \{ hasNextPage \} nodes \{ __typename \.\.\. on CheckRun \{ name status conclusion isRequired\(pullRequestNumber: \$number\) \} \.\.\. on StatusContext \{ context state isRequired\(pullRequestNumber: \$number\) \} \} \} \} \} \} \}/);
  assert.match(SNAPSHOT_QUERY, /beforeCommit \{ oid statusCheckRollup \{ state contexts\(first: 100\) \{ pageInfo \{ hasNextPage \} nodes \{ __typename \.\.\. on CheckRun \{ name status conclusion isRequired\(pullRequestNumber: \$number\) \} \.\.\. on StatusContext \{ context state isRequired\(pullRequestNumber: \$number\) \} \} \} \} \}/);
});

test("older heads where only an optional check failed do not spend the CI cap, a required failure does", () => {
  const optional = (letter) => rolled(letter, "FAILURE", [run("test"), failing("lint", false)]);
  const recent = recentOf(optional("b"), optional("c"), rolled("d", "FAILURE", [failing("test", true), failing("lint", false)]));
  assert.deepEqual(build(rawOf({ recent })).history.ciRedHeads, [oid("d")]);
});

test("a failing required status context counts, a failing optional one does not", () => {
  const recent = recentOf(rolled("b", "FAILURE", [status("ci/legacy", "FAILURE", true)]), rolled("c", "FAILURE", [status("ci/optional", "ERROR", false)]));
  assert.deepEqual(build(rawOf({ recent })).history.ciRedHeads, [oid("b")]);
});

test("a red head whose checks were not read or were cut off still counts, because a required failure cannot be ruled out", () => {
  const cut = { oid: oid("c"), statusCheckRollup: { state: "FAILURE", contexts: { pageInfo: { hasNextPage: true }, nodes: [failing("lint", false)] } } };
  const recent = recentOf(rolled("b", "FAILURE"), cut, rolled("d", "FAILURE", []));
  assert.deepEqual(build(rawOf({ recent })).history.ciRedHeads, [oid("b"), oid("c"), oid("d")]);
});

test("a replaced head follows the same rule: only a required failure counts", () => {
  const raw = rawOf({ timelineItems: { nodes: [forcePush(rolled("e", "FAILURE", [failing("lint", false)])), forcePush(rolled("f", "FAILURE", [failing("test", true)]))] } });
  assert.deepEqual(build(raw).history.ciRedHeads, [oid("f")]);
});

test("a changes-requested review from an outsider does not spend the review cap, one from a writer or a bot does", () => {
  const reviews = { nodes: [
    review("stranger", "User", "NONE", "CHANGES_REQUESTED", "b"),
    review("octo", "User", "OWNER", "CHANGES_REQUESTED", "c"),
    review("review-bot", "Bot", "NONE", "CHANGES_REQUESTED", "d"),
    review("drive-by", "User", "FIRST_TIME_CONTRIBUTOR", "CHANGES_REQUESTED", "e"),
  ] };
  assert.deepEqual(build(rawOf({ reviews })).history.reviewRedHeads, [oid("c"), oid("d")]);
});
