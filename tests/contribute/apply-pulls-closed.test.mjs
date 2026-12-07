import assert from "node:assert/strict";
import { test } from "node:test";
import { applySend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/apply.mjs";
import { readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { ISSUE_TEXT, PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const methods = (world) => world.upstream.writes().map((call) => call.method);

async function previewedPull(world) {
  await world.start();
  world.commitFix();
  return (await previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT })).data.previewId;
}

test("U4: pull requests that close after the preview stop the apply before the fork, the push and the pull request", async (t) => {
  const world = sendWorld(t);
  const id = await previewedPull(world);
  world.upstream.state.policy.pullRequests = "closed";
  const result = await applySend({ deps: world.deps, id });
  const lines = result.lines.join("\n");
  assert.equal(result.exit, EXIT.notReady, lines);
  assert.match(lines, /this cannot be sent as a fix: the project takes no pull requests from outsiders/);
  assert.match(lines, /send --issue-only --text-file <file>/);
  assert.deepEqual(result.data, { stage: "issue-only", reasons: ["policy"], verdict: null });
  assert.deepEqual(world.upstream.writes(), []);
  const record = readRecord({ home: world.home, id: "FIX-1" });
  assert.deepEqual({ state: record.state, pull: record.pull, fork: record.fork }, { state: "previewed", pull: null, fork: null });
});

test("U4: an issue preview is still sent when the pull requests close after it", async (t) => {
  const world = sendWorld(t);
  const preview = await previewSend({ deps: world.deps, key: null, issueOnly: true, text: ISSUE_TEXT });
  world.upstream.state.policy.pullRequests = "closed";
  const result = await applySend({ deps: world.deps, id: preview.data.previewId });
  assert.equal(result.exit, EXIT.ok, result.lines.join("\n"));
  assert.deepEqual(methods(world), ["createIssue"]);
});
