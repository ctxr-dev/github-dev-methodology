import assert from "node:assert/strict";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { callsTo, writeNames } from "./lib/calls.mjs";
import { ISSUE_QUERY, MATCHING_TITLE, PULL_QUERY, hitLines, issueRow, pullRow, seedHistory } from "./lib/duplicate-seeds.mjs";
import { assertHomeBeforeYes, watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { enter, startFix, stoppedWith } from "./lib/flow.mjs";
import { commitUpstreamFile } from "./lib/upstream-commit.mjs";
import { createContribWorld } from "./lib/world.mjs";

const ADDRESS = "https://github.com/ctxr-dev/calmer";
const searchQueries = (c) => callsTo(c.world, /^\/search\//).map((call) => call.query.q);

function assertStoppedBeforeAnyWrite(c, userRepo, upstream) {
  assert.deepEqual(writeNames(c.world), [], "the duplicate check wrote something");
  assertHomeBeforeYes(c.world.home);
  userRepo.assertUntouched();
  upstream.assertUntouched();
}

test("matching issues and pull requests, open and closed, stop the flow as at most five links and write nothing", async (t) => {
  const c = await createContribWorld(t);
  seedHistory(c, {
    issues: [issueRow(11, { state: "closed" }), issueRow(12), issueRow(13, { state: "closed" })],
    pulls: [pullRow(21), pullRow(22, { state: "open" }), pullRow(23)],
  });
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);

  const result = stoppedWith(enter(c, "no"), 3, /--distinct <number>/, "the entry with matching reports");
  assert.deepEqual(searchQueries(c), [ISSUE_QUERY, PULL_QUERY], "the searches are not keyed on the drift id, the command and the first error line");
  assert.deepEqual(hitLines(result), [
    `hit: issue #11 (closed) ${ADDRESS}/issues/11`,
    `hit: issue #12 (open) ${ADDRESS}/issues/12`,
    `hit: issue #13 (closed) ${ADDRESS}/issues/13`,
    `hit: pull #21 (closed) ${ADDRESS}/pull/21`,
    `hit: pull #22 (open) ${ADDRESS}/pull/22`,
  ]);
  assert.ok(result.stdout.includes(`issue #11 (title): ${MATCHING_TITLE}`), "the title of a hit is not shown inside the untrusted block");
  assert.match(result.stdout, /This may already be reported: .*\/issues\/11\. Same problem\?/);
  assert.doesNotMatch(result.stdout, /Issue only/, "the flow offered a choice while a duplicate stood");
  assertStoppedBeforeAnyWrite(c, userRepo, upstream);
});

test("each hit the user calls different drops out, and when none is left the flow goes on to the choice", async (t) => {
  const c = await createContribWorld(t);
  seedHistory(c, { issues: [issueRow(41, { state: "closed" }), issueRow(42)], pulls: [pullRow(43)] });
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);

  assert.equal(hitLines(stoppedWith(enter(c, "no"), 3, /Same problem\?/, "the entry")).length, 3);
  assert.deepEqual(hitLines(stoppedWith(enter(c, "no", ["--distinct", "41"]), 3, /Same problem\?/, "the entry after one different")).map((line) => line.split(" ")[2]), ["#42", "#43"]);
  assert.deepEqual(hitLines(stoppedWith(enter(c, "no", ["--distinct", "41,43"]), 3, /Same problem\?/, "the entry after two different")).map((line) => line.split(" ")[2]), ["#42"]);

  const through = ok(enter(c, "no", ["--distinct", "41,42,43"]), "the entry after every hit was called different");
  assert.deepEqual(hitLines(through), []);
  assert.match(through.stdout, /Issue only/);
  assert.match(through.stdout, /Fix and send/);
  assertStoppedBeforeAnyWrite(c, userRepo, upstream);
});

test("a hit that is not about this problem does not stop the flow", async (t) => {
  const c = await createContribWorld(t);
  seedHistory(c, { issues: [issueRow(51, { title: "gh 9.9.9 prints a different warning" })], pulls: [pullRow(52, { title: "docs: fix a typo" })] });

  const result = ok(enter(c, "no"), "the entry with reports about other problems");
  assert.deepEqual(hitLines(result), []);
  assert.match(result.stdout, /Fix and send/);
  assert.deepEqual(writeNames(c.world), []);
});

for (const [name, fault] of [
  ["an error answer", { kind: "status", status: 500 }],
  ["an answer that says it is incomplete", { kind: "status", status: 200, body: { total_count: 0, incomplete_results: true, items: [] } }],
]) {
  test(`a search that fails with ${name} stops the flow, because unknown is not clean`, async (t) => {
    const c = await createContribWorld(t);
    const userRepo = watchRepo(c.user.dir);
    const upstream = watchUpstream(c.world, c.upstream.bare);
    c.world.gh.inject({ when: { method: "GET", pathPattern: "^/search/" }, ...fault });

    const result = stoppedWith(enter(c, "no"), 1, /a search failed, so nothing is known and the flow stops/, "the entry with a failing search");
    assert.doesNotMatch(result.stdout, /Issue only|Fix and send/, "the flow offered a choice after a failed search");
    assertStoppedBeforeAnyWrite(c, userRepo, upstream);
  });
}

test("once the local copy exists, its log and changelog are searched too, and a hit there stops the flow", async (t) => {
  const c = await createContribWorld(t);
  commitUpstreamFile(c.world, c.upstream, { name: "src/version.mjs", text: "export const version = 2;\n", subject: "fix: read the version that gh@9.9.9 prints" });
  commitUpstreamFile(c.world, c.upstream, { name: "CHANGELOG.md", text: "# Changes\n\n- Calmer reads the output of gh --version again.\n- Calmer prints the size of a change.\n", subject: "docs: add the changelog" });

  const before = ok(enter(c, "no"), "the entry before the local copy exists");
  assert.match(before.stdout, /history search: skipped until the local copy exists/);
  assert.deepEqual(hitLines(before), []);

  startFix(c);
  const after = stoppedWith(enter(c, "no"), 3, /Same problem\?/, "the entry once the local copy exists");
  assert.doesNotMatch(after.stdout, /history search: skipped/);
  assert.deepEqual(hitLines(after), [
    "hit: a log entry (merged)",
    "hit: a changelog entry (merged)",
  ]);
  assert.match(after.stdout, /a log entry \(title\): fix: read the version that gh@9\.9\.9 prints/);
  assert.match(after.stdout, /in the history of the local copy/);
  assert.deepEqual(writeNames(c.world), []);
});
