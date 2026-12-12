import assert from "node:assert/strict";
import { test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, requestedRow, snapshotOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { id: "id-dana", kind: "human", who: "dana", when: "always", rules: {} };
const passthrough = { mask: async (text) => text };

function watched(requested, { reviewers = { dana } } = {}) {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = async () => snapshotOf({ requested });
  provider.changeHost.pullFor = async () => ({ number: 7 });
  const written = { out: [], err: [] };
  const released = [];
  const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker: passthrough });
  let time = Date.parse("2026-12-01T09:25:00.000Z");
  const fields = {
    changeHost: provider.changeHost, identity, lease: { key: "ENG-12", branch: "fix/eng-12" },
    runtime: { config: (key) => ({ "review.reviewers": reviewers })[key] },
    now: () => time, sleep: async (ms) => { time += ms; }, random: () => 0.5,
    releaseKey: async (key) => { released.push(key); return { exit: 0, lines: [] }; },
  };
  const done = main(["pr", "watch", "7", "--bounded", "5"], { output, loadMasker: async () => passthrough, makeContext: async (base) => ({ ...base, ...fields }) });
  return { done, written, released };
}

const text = (written) => written.out.join("");

test("a configured person nobody asked is the agent's turn: exit 3, the lease is kept, no nothing-for-you line", async () => {
  const { done, written, released } = watched([]);
  assert.equal(await done, 3);
  assert.deepEqual(released, []);
  assert.doesNotMatch(text(written), /nothing for you yet/);
});

test("a person who was asked is still the people-only wait: exit 0 and the lease is released", async () => {
  const { done, written, released } = watched([requestedRow(person("dana"), "2026-12-01T09:05:00.000Z")]);
  assert.equal(await done, 0);
  assert.deepEqual(released, ["ENG-12"]);
  assert.match(text(written), /PR 7 waits on dana since 2026-12-01 09:05 UTC, nothing for you yet\./);
});

test("one asked person and one nobody asked is still the agent's turn", async () => {
  const mallory = { id: "id-mallory", kind: "human", who: "mallory", when: "always", rules: {} };
  const { done, released } = watched([requestedRow(person("dana"), "2026-12-01T09:05:00.000Z")], { reviewers: { dana, mallory } });
  assert.equal(await done, 3);
  assert.deepEqual(released, []);
});
