import assert from "node:assert/strict";
import { test } from "node:test";
import { applySend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/apply.mjs";
import { previewDrift } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/preview.mjs";
import { readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const READY_FORK = Object.freeze({ state: "ready", repo: "alice/calmer", reason: null });
const methods = (world) => world.upstream.writes().map((call) => call.method);

async function productionDriftWorld(t) {
  const world = sendWorld(t);
  await world.start();
  world.commitFix();
  const made = await previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT });
  const shasOf = (preview) => preview.commits.map((commit) => commit.sha);
  world.deps.checks = { ...world.deps.checks, previewDrift: ({ preview, ...rest }) => previewDrift({ preview: { ...preview, shas: shasOf(preview) }, ...rest }) };
  return { world, id: made.data.previewId };
}

function forkBecomesReady(world) {
  const made = world.upstream.fork;
  world.upstream.fork = async (...args) => {
    const result = await made(...args);
    world.upstream.state.viewer = { ...world.upstream.state.viewer, fork: READY_FORK };
    return result;
  };
}

function failOnce(world, method, message) {
  const real = world.upstream[method];
  let failed = false;
  world.upstream[method] = async (...args) => {
    if (!failed) {
      failed = true;
      world.upstream.calls.push({ method, args });
      throw new Error(message);
    }
    return real(...args);
  };
}

test("M6: a rerun after the fork was made and the pull request failed resumes and opens one pull request", async (t) => {
  const { world, id } = await productionDriftWorld(t);
  forkBecomesReady(world);
  failOnce(world, "createPull", "network down");
  await assert.rejects(applySend({ deps: world.deps, id }), /network down/);
  const second = await applySend({ deps: world.deps, id });
  assert.equal(second.exit, 0, second.lines.join("\n"));
  assert.equal(second.data.stage, "opened");
  assert.deepEqual(methods(world), ["fork", "push", "createPull", "push", "createPull"]);
  assert.equal(readRecord({ home: world.home, id: "FIX-1" }).pull, 77);
});

test("M6: a rerun after the fork was made and the push failed resumes without making the fork again", async (t) => {
  const { world, id } = await productionDriftWorld(t);
  forkBecomesReady(world);
  failOnce(world, "push", "network down");
  await assert.rejects(applySend({ deps: world.deps, id }), /network down/);
  const second = await applySend({ deps: world.deps, id });
  assert.equal(second.exit, 0, second.lines.join("\n"));
  assert.equal(second.data.stage, "opened");
  assert.deepEqual(methods(world), ["fork", "push", "push", "createPull"]);
});

test("M6: a fork that appears with no record of this apply still renews the preview", async (t) => {
  const { world, id } = await productionDriftWorld(t);
  world.upstream.state.viewer = { ...world.upstream.state.viewer, fork: READY_FORK };
  const result = await applySend({ deps: world.deps, id });
  assert.equal(result.exit, 1);
  assert.equal(result.data.stage, "renewed");
  assert.match(result.lines[0], /your fork exists now/);
  assert.deepEqual(world.upstream.writes(), []);
});
