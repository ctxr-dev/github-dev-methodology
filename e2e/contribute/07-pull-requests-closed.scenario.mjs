import assert from "node:assert/strict";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { callsTo, writeNames, writesTo } from "./lib/calls.mjs";
import { assertHomeBeforeYes, underClones, watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { ISSUE_TEXT, applyPreview, contribute, enter, previewIssue, stoppedWith, writeText } from "./lib/flow.mjs";
import { DRIFT_ID, createContribWorld } from "./lib/world.mjs";

const NOT_READY = 3;
const CLOSED_TO_OUTSIDERS = { pullRequestCreationPolicy: "COLLABORATORS_ONLY" };
const BOTH_CLOSED = { ...CLOSED_TO_OUTSIDERS, viewerCanCreateIssues: false };
const ISSUES = "/repos/ctxr-dev/calmer/issues";
const forkCalls = (world) => callsTo(world, /\/forks/).map((call) => call.method);

test("pull requests closed to outsiders: the entry offers only the issue and start refuses the fix", async (t) => {
  const c = await createContribWorld(t, { policy: CLOSED_TO_OUTSIDERS });
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);

  const entry = ok(enter(c, "no"), "the entry with pull requests closed");
  assert.match(entry.stdout, /pull requests closed, issues open/);
  assert.match(entry.stdout, /pull requests are closed to outsiders, so this can only be an issue\./);
  assert.match(entry.stdout, /calmer contribute send --issue-only --text-file/);
  assert.doesNotMatch(entry.stdout, /Fix and send/, "the entry offered a fix that cannot be sent");
  assert.doesNotMatch(entry.stdout, /calmer contribute start/, "the entry pointed at contribute start");
  assert.deepEqual(writeNames(c.world), []);

  stoppedWith(contribute(c, ["start", "--from-drift", DRIFT_ID]), NOT_READY, /there is nothing to fix and send: use calmer contribute send --issue-only/, "contribute start with pull requests closed");
  assertHomeBeforeYes(c.world.home);
  assert.deepEqual(writeNames(c.world), []);
  assert.deepEqual(forkCalls(c.world), [], "a fork call ran with pull requests closed");
  upstream.assertUntouched();
  userRepo.assertUntouched();
});

test("pull requests closed to outsiders: the issue still goes out, with no fork and no clone", async (t) => {
  const c = await createContribWorld(t, { policy: CLOSED_TO_OUTSIDERS });
  ok(enter(c, "no"), "the entry with pull requests closed");
  const { result, id } = previewIssue(c);
  assert.match(result.stdout, /\*\*Writes \(1\)\*\*\n- open an issue/);
  ok(applyPreview(c, id), "contribute send --apply for the issue");
  assert.deepEqual(writeNames(c.world), [`POST ${ISSUES}`]);
  assert.equal(writesTo(c.world, "POST", ISSUES).length, 1);
  assert.deepEqual(forkCalls(c.world), []);
  assert.equal(underClones(c.world.home), false, "an issue made a managed clone");
});

test("pull requests and issues both closed: the flow stops, says so and writes nothing", async (t) => {
  const c = await createContribWorld(t, { policy: BOTH_CLOSED });
  const upstream = watchUpstream(c.world, c.upstream.bare);

  const entry = stoppedWith(enter(c, "no"), NOT_READY, /takes no pull requests and no issues from outsiders right now\. Nothing was done\./, "the entry with both closed");
  assert.match(entry.stdout, /pull requests closed, issues closed/);
  const issue = stoppedWith(contribute(c, ["send", "--issue-only", "--text-file", writeText(c, "issue", ISSUE_TEXT)]), NOT_READY, /takes no pull requests and no issues from outsiders right now/, "send --issue-only with both closed");
  assert.doesNotMatch(issue.stdout, /\*\*Preview /, "a preview was made with both closed");

  assert.deepEqual(writeNames(c.world), []);
  assert.deepEqual(callsTo(c.world, /^\/search\//).map((call) => call.path), [], "a search ran after the policy stop");
  assert.deepEqual(forkCalls(c.world), []);
  assertHomeBeforeYes(c.world.home);
  upstream.assertUntouched();
});
