import assert from "node:assert/strict";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { peopleWaitWords } from "../../plugins/calmer/skills/calmer/scripts/core/watch/people-wait.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, requestedRow, snapshotOf, teamOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const NOW = "2026-12-01T09:25:00.000Z";
const reviewerOf = (name, kind = "human", who = name) => ({ kind, who, id: kind === "team" ? `team-${name}` : `id-${name}`, when: "always", rules: {} });
const teamRow = { id: "team-acme/core", login: "acme/core", kind: "unknown", association: "none", writeAccess: false };
const registry = { dana: reviewerOf("dana"), eve: reviewerOf("eve"), "acme/core": reviewerOf("acme/core", "team") };
const askedAll = [
  requestedRow(person("dana"), "2026-12-01T09:05:00.000Z"),
  requestedRow(person("eve"), "2026-12-01T09:02:00.000Z"),
  requestedRow(teamRow, "2026-12-01T09:10:00.000Z"),
];
const snapshotFor = (requested) => snapshotOf({ requested, review: { requestedTeams: requested.some((row) => row.who.id === teamRow.id) ? [teamOf("acme/core")] : [] } });
const wordsFor = (snapshot, reviewers) => peopleWaitWords({ pr: 7, result: attention({ snapshot, reviewers, now: NOW }), snapshot, reviewers });

test("when two people and a team hold the pull request the line names all three and the oldest request", () => {
  assert.equal(wordsFor(snapshotFor(askedAll), registry), "PR 7 waits on dana, eve, acme/core since 2026-12-01 09:02 UTC, nothing for you yet.");
});

test("when one person holds the pull request the line names that person and the time of the request", () => {
  const snapshot = snapshotFor(askedAll.slice(0, 1));
  assert.equal(wordsFor(snapshot, { dana: registry.dana }), "PR 7 waits on dana since 2026-12-01 09:05 UTC, nothing for you yet.");
});

test("a registry name that differs from the login is shown as the login", () => {
  const reviewers = { lead: reviewerOf("dana", "human", "dana") };
  assert.equal(wordsFor(snapshotFor(askedAll.slice(0, 1)), reviewers), "PR 7 waits on dana since 2026-12-01 09:05 UTC, nothing for you yet.");
});

test("pr watch prints every waiting party and the oldest time when it ends on people", async () => {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = async () => snapshotFor(askedAll);
  provider.changeHost.pullFor = async () => ({ number: 7 });
  const output = [];
  let time = Date.parse(NOW);
  const ctx = {
    changeHost: provider.changeHost, identity, lease: null,
    runtime: { config: (key) => ({ "review.reviewers": registry })[key] },
    now: () => time, sleep: async (ms) => { time += ms; }, random: () => 0.5, output: { line: async (text) => output.push(text) },
  };
  const result = await watch.run(["7", "--bounded", "5"], ctx);
  assert.equal(result.exit, 0);
  assert.equal(output.at(-1), "PR 7 waits on dana, eve, acme/core since 2026-12-01 09:02 UTC, nothing for you yet.");
});
