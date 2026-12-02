import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { callsTo, postedTexts, writeNames, writesTo } from "./lib/calls.mjs";
import { assertHomeBeforeYes, underClones, watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { ISSUE_TEXT, applyPreview, enter, previewIssue } from "./lib/flow.mjs";
import { assertNoLeak, proveDetectorCanFail, userNames } from "./lib/leak.mjs";
import { createContribWorld } from "./lib/world.mjs";

const ISSUES = "/repos/ctxr-dev/calmer/issues";
const ISSUE_URL = "https://github.com/ctxr-dev/calmer/issues/1";

test("an issue only goes from the choice to one issue with a title and a body, and no fork, clone or branch exists", async (t) => {
  const c = await createContribWorld(t);
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);

  const entry = ok(enter(c, "no"), "the entry with the answer no");
  assert.match(entry.stdout, /Issue only/);
  assert.match(entry.stdout, /calmer contribute send --issue-only --text-file/);
  assert.deepEqual(writeNames(c.world), [], "the entry wrote something");
  assertHomeBeforeYes(c.world.home);

  const { result, id } = previewIssue(c);
  assert.match(result.stdout, /\*\*Writes \(1\)\*\*\n- open an issue/);
  assert.match(result.stdout, /Nothing has been sent\./);
  assert.deepEqual(writeNames(c.world), [], "the preview wrote something");

  const applied = ok(applyPreview(c, id), "contribute send --apply for the issue");
  assert.match(applied.stdout, new RegExp(`opened: ${ISSUE_URL}`));
  assert.deepEqual(writeNames(c.world), [`POST ${ISSUES}`]);
  const [posted] = writesTo(c.world, "POST", ISSUES);
  assert.deepEqual(Object.keys(posted.body).sort(), ["body", "title"], "the issue request holds more than a title and a body");
  assert.equal(posted.body.title, ISSUE_TEXT.summary);
  assert.match(posted.body.body, /## What happened/);
  assert.deepEqual(callsTo(c.world, /\/issues\/1$/).map((call) => call.method), ["GET"], "the issue was not read back");

  assert.deepEqual(callsTo(c.world, /\/forks$/).map((call) => call.method), [], "an issue only made a fork");
  assert.equal(underClones(c.world.home), false, "an issue only made a managed clone");
  assert.deepEqual(c.world.gitOk(["ls-remote", c.fork.path]).split("\n").filter(Boolean), [], "an issue only pushed a branch to the fork");
  const record = JSON.parse(readFileSync(join(c.world.home, "contrib", `issue-${id}`, "record.json"), "utf8"));
  assert.deepEqual({ mode: record.mode, state: record.state, issue: record.issue, url: record.url }, { mode: "issue", state: "opened", issue: 1, url: ISSUE_URL });
  assert.deepEqual([record.fork, record.branch, record.worktree, record.clone], [null, null, null, null]);

  upstream.assertUntouched();
  userRepo.assertUntouched();
  const names = userNames(c);
  proveDetectorCanFail(names);
  assertNoLeak(postedTexts(c.world), names, "the posted issue");
});

test("applying the same issue preview twice opens one issue", async (t) => {
  const c = await createContribWorld(t);
  ok(enter(c, "no"), "the entry with the answer no");
  const { id } = previewIssue(c);
  ok(applyPreview(c, id), "the first apply");
  const again = ok(applyPreview(c, id), "the second apply");
  assert.match(again.stdout, new RegExp(`already opened: ${ISSUE_URL}`));
  assert.equal(writesTo(c.world, "POST", ISSUES).length, 1, "the second apply made a second issue");
});
