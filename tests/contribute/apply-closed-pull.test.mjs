import assert from "node:assert/strict";
import { test } from "node:test";
import { applySend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/apply.mjs";
import { readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const URL = "https://github.com/ctxr-dev/calmer/pull/77";

async function applied(t, pull) {
  const world = sendWorld(t, { upstream: { pull } });
  await world.start();
  world.commitFix();
  const { data } = await previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT });
  return { world, result: await applySend({ deps: world.deps, id: data.previewId }) };
}

for (const state of ["closed", "merged"]) {
  test(`R5-OU-28: a pull request that is already ${state} is not announced as opened and gets no watch hint`, async (t) => {
    const { world, result } = await applied(t, { state, created: false });
    const lines = result.lines.join("\n");
    assert.equal(result.exit, EXIT.ok, lines);
    assert.doesNotMatch(lines, /^opened:|to follow it|pr watch/m);
    assert.equal(lines, `the pull request ${URL} is ${state}: it was not reopened and nothing more was sent`);
    assert.deepEqual(result.data, { stage: state, pull: 77, url: URL });
    assert.equal(readRecord({ home: world.home, id: "FIX-1" }).state, state);
  });
}

test("R5-OU-28 control: an open pull request is announced as opened with the watch hint", async (t) => {
  const { world, result } = await applied(t, {});
  assert.equal(result.exit, EXIT.ok, result.lines.join("\n"));
  assert.equal(result.lines[0], `opened: ${URL}`);
  assert.match(result.lines[1], /^to follow it, run in .+: calmer pr watch 77 --bounded$/);
  assert.deepEqual(result.data, { stage: "opened", pull: 77, url: URL });
  assert.equal(readRecord({ home: world.home, id: "FIX-1" }).state, "opened");
});
