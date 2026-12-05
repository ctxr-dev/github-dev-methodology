import assert from "node:assert/strict";
import { test } from "node:test";
import { applySend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/apply.mjs";
import { checkContribution } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/preview.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git as plainGit } from "../worktrees/lib/env.mjs";
import { DISCLOSURE, NOREPLY, contribution } from "./lib/checks-world.mjs";
import { MASKER, TOKEN } from "./lib/scan-masker.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const REFUSAL = ["The diff holds what looks like a secret (a token, in docs/two.md, commit 1234567, line 1). Take it out, then try again."];
const FIRST_COMMIT_LINE = /^A commit message holds what looks like a secret \(.+, commit [0-9a-f]{7}, line 1\)\. Take it out, then try again\.$/;

async function previewedTwoCommits(world) {
  await world.start();
  const worktree = world.commitFix();
  writeFiles(worktree, { "docs/two.md": "two\n" });
  plainGit(worktree, "add", "-A");
  plainGit(worktree, "commit", "-q", "-m", "docs: a second commit");
  const made = await previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT });
  return { id: made.data.previewId, worktree };
}

function watching(world, verdict) {
  const seen = [];
  const checkContribution = async ({ facts }) => {
    seen.push({ facts, writes: world.upstream.writes().length });
    return verdict;
  };
  return { seen, deps: { ...world.deps, checks: { ...world.deps.checks, checkContribution } } };
}

test("apply hands the checks every commit that it pushes, the head that it pushes and the diff of both, before any write", async (t) => {
  const world = sendWorld(t);
  const { id, worktree } = await previewedTwoCommits(world);
  const { seen, deps } = watching(world, { ok: true, lines: [] });
  const result = await applySend({ deps, id });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const pushed = plainGit(worktree, "rev-list", "--reverse", `${world.tip}..HEAD`).split("\n");
  assert.equal(pushed.length, 2);
  assert.equal(seen.length, 1);
  const { facts, writes } = seen[0];
  assert.deepEqual(facts.commits.map((commit) => commit.sha), pushed);
  assert.equal(facts.headSha, plainGit(worktree, "rev-parse", "HEAD"));
  assert.equal(facts.baseTip, world.tip);
  assert.match(facts.diff, /^\+export const answer = 42;$/m);
  assert.match(facts.diff, /^\+two$/m);
  assert.equal(writes, 0);
  const push = world.upstream.writes().find((call) => call.method === "push");
  assert.equal(push.args.sha, facts.headSha);
});

test("a refusal of the checks stops apply before any write, prints the refusal as it is and leaves the record previewed", async (t) => {
  const world = sendWorld(t);
  const { id } = await previewedTwoCommits(world);
  const { seen, deps } = watching(world, { ok: false, lines: REFUSAL });
  const result = await applySend({ deps, id });
  assert.equal(result.exit, 1);
  assert.deepEqual(result.lines, REFUSAL);
  assert.equal(seen.length, 1);
  assert.deepEqual(world.upstream.writes(), []);
  assert.equal(world.record().state, "previewed");
});

test("checkContribution scans every commit of the pull, so a token in the first of two commits is refused", async (t) => {
  const c = contribution(t);
  const first = c.commit({ message: `fix: a thing ${TOKEN}\n\n${DISCLOSURE}` });
  const second = c.commit({ file: "b.txt", text: "b\n" });
  const message = `fix: a thing\n\n${DISCLOSURE}`;
  const facts = {
    mode: "pull", title: "fix: a thing", body: "What was wrong.\n\nAn AI helped.", branch: "fix/fix-1", baseTip: c.base, headSha: second, forkLogin: "patricia-pat", forkExists: true, draft: false,
    commits: [first, second].map((sha) => ({ sha, subject: "fix: a thing", message })), diffStat: "2 files changed", diff: "", paths: ["a.txt", "b.txt"], redaction: { masked: 0 },
  };
  const result = await checkContribution({ checks: { ...c.ports, worktree: c.worktree, noreply: NOREPLY, masker: MASKER }, facts });
  assert.equal(result.ok, false);
  assert.equal(result.lines.length, 1);
  assert.match(result.lines[0], FIRST_COMMIT_LINE);
  assert.match(result.lines[0], new RegExp(`commit ${first.slice(0, 7)},`));
});
