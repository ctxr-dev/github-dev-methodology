import assert from "node:assert/strict";
import { test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { OLD, person, reviewRow, snapshotOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { id: "id-dana", kind: "human", who: "dana", when: "always", rules: {} };
const passthrough = { mask: async (text) => text };

async function invoke(argv, snapshot) {
  const provider = createFakeProvider();
  const requests = [];
  provider.changeHost.snapshot = async () => snapshot;
  provider.changeHost.pullFor = async () => ({ number: 7 });
  const ask = provider.changeHost.requestReviews;
  provider.changeHost.requestReviews = async (ref, wanted) => { requests.push(wanted); return ask(ref, wanted); };
  const written = [];
  const released = [];
  const output = createOutput({ out: (text) => written.push(text), err: () => {}, masker: passthrough });
  let time = Date.parse("2026-12-01T09:25:00.000Z");
  let slept = 0;
  const fields = {
    changeHost: provider.changeHost, identity, lease: { key: "ENG-12", branch: "fix/eng-12" },
    runtime: { config: (key) => ({ "review.reviewers": { dana } })[key] },
    now: () => time, sleep: async (ms) => { time += ms; slept += ms; }, random: () => 0.5,
    releaseKey: async (key) => { released.push(key); return { exit: 0, lines: [] }; },
  };
  const exit = await main(argv, { output, loadMasker: async () => passthrough, makeContext: async (base) => ({ ...base, ...fields }) });
  return { exit, text: written.join(""), released, requests, slept };
}

const commented = (sha) => snapshotOf({ reviews: [reviewRow(person("dana"), "commented", sha)] });

test("R6-OU-7: a person whose only review of the head is a comment is asked already, so the watch ends as a wait on that person", async () => {
  const found = await invoke(["pr", "watch", "7", "--bounded", "540"], commented());
  assert.equal(found.exit, 0);
  assert.deepEqual(found.released, ["ENG-12"]);
  assert.match(found.text, /PR 7 waits on dana since 2026-12-01 09:00 UTC, nothing for you yet\./);
});

test("R6-OU-7: for that person request-reviews has nothing to send, so the two commands do not send the agent in a loop", async () => {
  const snapshot = commented();
  const watched = await invoke(["pr", "watch", "7", "--bounded", "540"], snapshot);
  const asked = await invoke(["pr", "request-reviews", "7"], snapshot);
  assert.equal(watched.exit, 0);
  assert.equal(asked.exit, 0);
  assert.deepEqual(asked.requests, []);
  assert.match(asked.text, /nothing to request/);
});

test("R6-OU-7: a comment on an older head leaves the person unasked on the new head: exit 3, the lease is kept", async () => {
  const found = await invoke(["pr", "watch", "7", "--bounded", "5"], commented(OLD));
  assert.equal(found.exit, 3);
  assert.deepEqual(found.released, []);
  assert.doesNotMatch(found.text, /nothing for you yet/);
});
