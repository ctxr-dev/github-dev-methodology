import assert from "node:assert/strict";
import { test } from "node:test";
import { NEEDS_YOU } from "../../plugins/calmer/skills/calmer/scripts/core/config/cmd-guard.mjs";
import { applySend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/apply.mjs";
import { readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git as plainGit } from "../worktrees/lib/env.mjs";
import { ISSUE_TEXT, PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const methods = (world) => world.upstream.writes().map((call) => call.method);

async function previewedPull(world) {
  await world.start();
  const worktree = world.commitFix();
  const made = await previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT });
  return { id: made.data.previewId, worktree };
}

const previewedIssue = async (world) => (await previewSend({ deps: world.deps, key: null, issueOnly: true, text: ISSUE_TEXT })).data.previewId;

test("apply makes the missing fork, pushes once and opens one draft pull request, recording the number at once", async (t) => {
  const world = sendWorld(t);
  const { id, worktree } = await previewedPull(world);
  const result = await applySend({ deps: world.deps, id });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.deepEqual(methods(world), ["fork", "push", "createPull"]);
  const [, push, pull] = world.upstream.writes();
  assert.deepEqual({ dir: push.args.dir, branch: push.args.branch, sha: push.args.sha }, { dir: worktree, branch: "fix/fix-1", sha: plainGit(worktree, "rev-parse", "HEAD") });
  assert.deepEqual({ base: pull.args.base, branch: pull.args.branch, draft: pull.args.draft }, { base: "main", branch: "fix/fix-1", draft: true });
  assert.match(result.lines.join("\n"), /https:\/\/github\.com\/ctxr-dev\/calmer\/pull\/77/);
  const record = readRecord({ home: world.home, id: "FIX-1" });
  assert.deepEqual({ pull: record.pull, state: record.state, fork: record.fork }, { pull: 77, state: "opened", fork: "alice/calmer" });
});

test("a fork that is ready is not made again", async (t) => {
  const world = sendWorld(t, { upstream: { viewer: { fork: { state: "ready", repo: "alice/calmer", reason: null } } } });
  const { id } = await previewedPull(world);
  await applySend({ deps: world.deps, id });
  assert.deepEqual(methods(world), ["push", "createPull"]);
});

test("a moved base refuses the old preview, prints a new one and writes nothing", async (t) => {
  const world = sendWorld(t);
  const { id } = await previewedPull(world);
  writeFiles(world.repo, { "docs/moved.md": "moved\n" });
  plainGit(world.repo, "add", "-A");
  plainGit(world.repo, "commit", "-q", "-m", "moved");
  plainGit(world.repo, "push", "-q", world.bare, "main");
  world.upstream.state.policy.baseTip = plainGit(world.bare, "rev-parse", "refs/heads/main");
  const result = await applySend({ deps: world.deps, id });
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /changed since the preview/);
  assert.notEqual(result.data.previewId, id);
  assert.deepEqual(world.upstream.writes(), []);
});

test("a terminal under a client binary is refused with the needs-you text and writes nothing", async (t) => {
  const world = sendWorld(t);
  const { id } = await previewedPull(world);
  Object.assign(world.deps, { isTerminal: true, exec: { ...world.deps.exec, clientAncestor: () => "claude" } });
  const result = await applySend({ deps: world.deps, id });
  assert.deepEqual({ exit: result.exit, lines: result.lines }, { exit: 1, lines: [NEEDS_YOU] });
  assert.deepEqual(world.upstream.writes(), []);
});

test("C177: a terminal whose environment shows a client is refused even when no client binary is an ancestor, as a reparented child is", async (t) => {
  for (const id of ["claude", "codex", "omp"]) {
    const world = sendWorld(t);
    const { id: previewId } = await previewedPull(world);
    Object.assign(world.deps, { isTerminal: true, client: { id }, exec: { ...world.deps.exec, clientAncestor: () => null } });
    const result = await applySend({ deps: world.deps, id: previewId });
    assert.deepEqual({ exit: result.exit, lines: result.lines }, { exit: 1, lines: [NEEDS_YOU] }, id);
    assert.deepEqual(world.upstream.writes(), [], id);
  }
});

test("L7: with no terminal a client binary as an ancestor does not refuse the apply, the hook of the client gates it", async (t) => {
  const world = sendWorld(t);
  const { id } = await previewedPull(world);
  Object.assign(world.deps, { isTerminal: false, client: { id: "claude" }, exec: { ...world.deps.exec, clientAncestor: () => "claude" } });
  const result = await applySend({ deps: world.deps, id });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.deepEqual(methods(world), ["fork", "push", "createPull"]);
});

test("a terminal with no client shows the whole text and sends only after a y", async (t) => {
  const world = sendWorld(t);
  const { id } = await previewedPull(world);
  Object.assign(world.deps, { isTerminal: true, client: null, exec: { ...world.deps.exec, clientAncestor: () => null } });
  world.terminal.answer = "n";
  const declined = await applySend({ deps: world.deps, id });
  assert.deepEqual({ exit: declined.exit, lines: declined.lines }, { exit: 0, lines: ["Nothing was sent."] });
  assert.deepEqual(world.upstream.writes(), []);
  assert.match(world.terminal.asked[0], /accept the new version line/);
  world.terminal.answer = "y";
  assert.equal((await applySend({ deps: world.deps, id })).exit, 0);
  assert.deepEqual(methods(world), ["fork", "push", "createPull"]);
});

test("an unknown preview id is refused and writes nothing", async (t) => {
  const world = sendWorld(t);
  const result = await applySend({ deps: world.deps, id: "0123456789abcdef" });
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /no preview/);
  assert.deepEqual(world.upstream.calls, []);
});

test("U3: a check of the commits that fails after the preview stops the apply before any fork, push or pull request", async (t) => {
  const world = sendWorld(t);
  const { id, worktree } = await previewedPull(world);
  const seen = [];
  const refusal = "calmer: the push scan found a token in the commits";
  world.deps.checks.checkContribution = async ({ facts }) => {
    seen.push(facts);
    return { ok: false, lines: [refusal] };
  };
  const result = await applySend({ deps: world.deps, id });
  assert.deepEqual({ exit: result.exit, lines: result.lines }, { exit: 1, lines: [refusal] });
  assert.deepEqual(seen.map(({ mode, branch, headSha }) => ({ mode, branch, headSha })), [{ mode: "pull", branch: "fix/fix-1", headSha: plainGit(worktree, "rev-parse", "HEAD") }]);
  assert.deepEqual(world.upstream.writes(), []);
  assert.equal(readRecord({ home: world.home, id: "FIX-1" }).state, "previewed");
});

test("a web hand-off prints the compare address and the body to paste and opens nothing", async (t) => {
  const compare = "https://github.com/ctxr-dev/calmer/compare/main...alice:fix/fix-1?expand=1";
  const world = sendWorld(t, { upstream: { pull: { kind: "handoff", url: compare, bodyInUrl: false } } });
  const { id } = await previewedPull(world);
  const result = await applySend({ deps: world.deps, id });
  assert.equal(result.exit, 0);
  assert.match(result.lines.join("\n"), new RegExp(compare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(result.lines.join("\n"), /Written with AI assistance\./);
  const record = readRecord({ home: world.home, id: "FIX-1" });
  assert.deepEqual({ pull: record.pull, state: record.state }, { pull: null, state: "handoff" });
});

test("an issue apply records the time before the first attempt and the number as soon as it is posted", async (t) => {
  const world = sendWorld(t);
  const id = await previewedIssue(world);
  const result = await applySend({ deps: world.deps, id });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.deepEqual(methods(world), ["createIssue"]);
  const { args } = world.upstream.writes()[0];
  assert.equal(args.since, new Date(world.clock.now).toISOString());
  const record = readRecord({ home: world.home, id: `issue-${id}` });
  assert.deepEqual({ issue: record.issue, state: record.state, since: record.since }, { issue: 12, state: "opened", since: args.since });
  assert.match(result.lines.join("\n"), /https:\/\/github\.com\/ctxr-dev\/calmer\/issues\/12/);
});

test("a rerun after a failed issue request keeps the first time and a finished issue is not made twice", async (t) => {
  const failing = { createIssue: Object.assign(new Error("calmer: the request failed"), { code: "request_failed" }) };
  const world = sendWorld(t, { upstream: { failing } });
  const id = await previewedIssue(world);
  await assert.rejects(() => applySend({ deps: world.deps, id }), /request failed/);
  const first = readRecord({ home: world.home, id: `issue-${id}` }).since;
  world.clock.now += 60_000;
  delete failing.createIssue;
  assert.equal((await applySend({ deps: world.deps, id })).exit, 0);
  assert.deepEqual(world.upstream.writes().map((call) => call.args.since), [first, first]);
  const again = await applySend({ deps: world.deps, id });
  assert.equal(again.exit, 0);
  assert.equal(world.upstream.writes().length, 2);
  assert.match(again.lines.join("\n"), /already opened/);
});
