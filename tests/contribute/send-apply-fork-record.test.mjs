import assert from "node:assert/strict";
import { test } from "node:test";
import { applySend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/apply.mjs";
import { recordFork } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/fork-record.mjs";
import { UPSTREAM_ID } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { loadKey } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { remoteStatus, urlIdentity } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const FORK_URL = "https://github.com/alice/calmer.git";
const UPSTREAM_URL = "https://github.com/ctxr-dev/calmer.git";

const statusOf = (world, url) => remoteStatus({ home: world.home, atomic: world.deps.atomic, key: loadKey(world.home), repo: UPSTREAM_ID, name: "fork", urlId: urlIdentity(url) });

async function sendPull(world) {
  await world.start();
  world.commitFix();
  const made = await previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT });
  return applySend({ deps: world.deps, id: made.data.previewId });
}

test("a send that pushes to the fork records the fork remote under the upstream, so a plain push to it can be found later", async (t) => {
  const world = sendWorld(t);
  assert.equal(statusOf(world, FORK_URL), "unknown");
  const result = await sendPull(world);
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.equal(statusOf(world, FORK_URL), "known");
});

test("the fork that is recorded is the fork of the viewer and never the upstream", async (t) => {
  const world = sendWorld(t);
  await sendPull(world);
  assert.equal(statusOf(world, UPSTREAM_URL), "changed");
});

test("recording the same fork twice keeps one identity", async (t) => {
  const world = sendWorld(t);
  await recordFork({ deps: world.deps, fork: "alice/calmer" });
  await recordFork({ deps: world.deps, fork: "alice/calmer" });
  assert.equal(statusOf(world, FORK_URL), "known");
});
