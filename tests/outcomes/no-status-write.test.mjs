import assert from "node:assert/strict";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { snapshotOf } from "../reviewers/lib/snapshots.mjs";
import { DANA, IDENTITY, clockAt, feed, sequence } from "../reviewers/lib/watch-world.mjs";
import { readJson } from "./lib/world.mjs";

const cases = readJson("tests/fixtures/outcomes/attention-cases.json");
const VERDICTS = ["agent", "you", "waiting", "ready", "done"];

const tupleFor = (verdict) => {
  const { expect } = cases.find((entry) => entry.expect.verdict === verdict);
  return { verdict: expect.verdict, event: expect.event, reason: expect.reason, needs_you: expect.needs_you, exit: expect.exit };
};

function worldFor(verdict) {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = feed([snapshotOf()]).snapshot;
  const clock = clockAt();
  const output = [];
  const ctx = {
    changeHost: provider.changeHost,
    workItems: provider.workItems,
    identity: IDENTITY,
    runtime: { config: (key) => ({ "review.reviewers": DANA })[key] },
    attention: sequence([tupleFor(verdict)]),
    now: clock.now,
    sleep: clock.sleep,
    random: () => 0.5,
    output: { line: async (text) => output.push(text) },
  };
  return { ctx, provider, output };
}

test("D765: pr watch prints each of the five verdicts and writes no Status, so the fake provider records no work-item call", async () => {
  assert.deepEqual([...new Set(cases.map((entry) => entry.expect.verdict))].sort(), [...VERDICTS].sort());
  for (const verdict of VERDICTS) {
    const { ctx, provider, output } = worldFor(verdict);
    await watch.run(["7", "--bounded", "1"], ctx);
    assert.equal(output.length > 0, true, `${verdict} printed a line`);
    assert.deepEqual(provider.calls.filter((entry) => entry.name.startsWith("workItems.")), [], `${verdict} made a work-item call`);
    assert.equal(provider.calls.every((entry) => entry.name === "changeHost.snapshot"), true, `${verdict} made a call that is not a read of the pull request`);
  }
});
