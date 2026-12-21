import assert from "node:assert/strict";
import { test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, reviewRow, snapshotOf } from "../reviewers/lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { id: "id-dana", kind: "human", who: "dana", when: "always", rules: {} };
const passthrough = { mask: async (text) => text };
const thread = (resolved) => ({ id: "T1", author: person("dana"), resolved, outdated: false, lastAuthor: person("octo"), commenters: [person("dana"), person("octo")], severity: "top" });

async function watched(snapshot) {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = async () => snapshot;
  provider.changeHost.pullFor = async () => ({ number: 7 });
  const written = [];
  const output = createOutput({ out: (text) => written.push(text), err: () => {}, masker: passthrough });
  let time = Date.parse("2026-12-01T09:25:00.000Z");
  const fields = {
    changeHost: provider.changeHost, identity, lease: { key: "ENG-12", branch: "fix/eng-12" },
    runtime: { config: (key) => ({ "review.reviewers": { dana } })[key] },
    now: () => time, sleep: async (ms) => { time += ms; }, random: () => 0.5,
    releaseKey: async () => ({ exit: 0, lines: [] }),
  };
  const exit = await main(["pr", "watch", "7", "--bounded", "5"], { output, loadMasker: async () => passthrough, makeContext: async (base) => ({ ...base, ...fields }) });
  return { exit, text: written.join("") };
}

const NOT_READY = /review_pending|waits on dana/;

test("R6-OU-3: a blocking person whose only review of the head is a comment is not green when the thread of that comment is resolved", async () => {
  const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), "commented")], threads: [thread(true)] }));
  assert.notEqual(exit, 4);
  assert.doesNotMatch(text, /all_green/);
  assert.match(text, NOT_READY);
});

test("R6-OU-3: the same person is not green when the thread of that comment is outdated", async () => {
  const outdated = { ...thread(false), outdated: true };
  const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), "commented")], threads: [{ ...outdated, severity: "lower" }] }));
  assert.notEqual(exit, 4);
  assert.doesNotMatch(text, /all_green/);
});

test("R6-OU-3: an approval of the head with a resolved thread is still green and ready for the user", async () => {
  const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), "approved")], threads: [thread(true)] }));
  assert.equal(exit, 4);
  assert.match(text, /all_green/);
});

test("R6-OU-3: a person with a resolved thread and no review at all keeps the earlier reading", async () => {
  const { exit, text } = await watched(snapshotOf({ threads: [thread(true)] }));
  assert.equal(exit, 4);
  assert.match(text, /all_green/);
});
