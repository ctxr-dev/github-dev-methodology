import assert from "node:assert/strict";
import { test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, reviewRow, snapshotOf } from "../reviewers/lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { id: "id-dana", kind: "human", who: "dana", when: "always", rules: {} };
const passthrough = { mask: async (text) => text };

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

for (const state of ["dismissed", "pending"]) {
  test(`R7-OU-2: a ${state} review of a blocking person is no verdict, the person stays owed`, async () => {
    const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), state)] }));
    assert.notEqual(exit, 4);
    assert.doesNotMatch(text, /all_green/);
    assert.match(text, NOT_READY);
  });
}

test("R7-OU-2: a dismissed review next to a thread of the same person is still no verdict", async () => {
  const thread = { id: "T1", author: person("dana"), resolved: true, outdated: false, lastAuthor: person("octo"), commenters: [person("dana"), person("octo")], severity: "top" };
  const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), "dismissed")], threads: [thread] }));
  assert.notEqual(exit, 4);
  assert.doesNotMatch(text, /all_green/);
  assert.match(text, NOT_READY);
});

test("R7-OU-2: an approval of the head is still green and ready for the user", async () => {
  const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), "approved")] }));
  assert.equal(exit, 4);
  assert.match(text, /all_green/);
});

test("R7-OU-2: a change request of the head still stops the pull request", async () => {
  const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), "changes_requested")] }));
  assert.doesNotMatch(text, /all_green/);
  assert.match(text, /changes_requested|red/);
  assert.notEqual(exit, 0);
});

test("R7-OU-2: a dismissed review after an approval of the head leaves the approval standing", async () => {
  const { exit, text } = await watched(snapshotOf({ reviews: [reviewRow(person("dana"), "approved"), reviewRow(person("dana"), "dismissed")] }));
  assert.equal(exit, 4);
  assert.match(text, /all_green/);
});
