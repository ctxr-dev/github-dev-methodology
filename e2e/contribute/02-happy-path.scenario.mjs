import assert from "node:assert/strict";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { postedTexts, writeNames, writesTo } from "./lib/calls.mjs";
import { assertHomeBeforeYes, watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { applyPreview, commitFix, enter, previewPull, startFix } from "./lib/flow.mjs";
import { assertNoLeak, proveDetectorCanFail, userNames } from "./lib/leak.mjs";
import { BRANCH, LOGIN, createContribWorld } from "./lib/world.mjs";

test("a fix goes from the first question to one pull request from the fork, and the upstream refs do not move", async (t) => {
  const c = await createContribWorld(t);
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);

  const entry = ok(enter(c, "no"), "the entry with the answer no");
  assert.match(entry.stdout, /Fix and send/);
  assert.deepEqual(writeNames(c.world), [], "the entry wrote something");
  assertHomeBeforeYes(c.world.home);

  startFix(c);
  const head = commitFix(c);
  const { result, id } = previewPull(c);
  assert.match(result.stdout, /create your fork/);
  assert.deepEqual(writeNames(c.world), [], "the preview wrote something");

  ok(applyPreview(c, id), "contribute send --apply");
  assert.deepEqual(writeNames(c.world), ["POST /repos/ctxr-dev/calmer/forks", "POST /repos/ctxr-dev/calmer/pulls"]);
  const [pull] = writesTo(c.world, "POST", "/repos/ctxr-dev/calmer/pulls");
  assert.equal(pull.body.head, `${LOGIN}:${BRANCH}`);
  assert.equal(pull.body.maintainer_can_modify, true);
  assert.equal(pull.body.draft, true);
  assert.match(pull.body.body, /## Not run here/);

  const pushed = c.world.gitOk(["ls-remote", c.fork.path]).split("\n").filter(Boolean);
  assert.deepEqual(pushed, [`${head}\trefs/heads/${BRANCH}`], "the fork holds more than the one pushed branch");
  upstream.assertUntouched();
  userRepo.assertUntouched();

  const listed = ok(c.world.calmerGh(["status"], { cwd: c.worktree }), "calmer status after the pull request is open");
  assert.match(listed.stdout, /^\s*FIX-1, pull request 1: \S/m, `the status does not show the pull request of FIX-1:\n${listed.stdout}`);

  const names = userNames(c);
  proveDetectorCanFail(names);
  assertNoLeak(postedTexts(c.world), names, "the posted pull request");
});
