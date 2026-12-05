import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { freshInstallProblems, nameProblems } from "../../tests/helpers/footprint.mjs";
import { answers, ok, previewId } from "./lib/cli.mjs";
import { openPull, pullWorld } from "./lib/pulls.mjs";
import { remoteProblems, watchFootprint } from "./lib/watch.mjs";
import { createWorld } from "./lib/world.mjs";

const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-A" };
const NAMING = ["--key", "ABC-123", "--type", "feat", "--title", "Handle empty password at login"];
const LOCAL_ONLY = ["calmer"];
const NO_REVIEWS = "this profile does not use reviews";

function commitAndPush(world, worktree, branch) {
  mkdirSync(join(worktree, "src"), { recursive: true });
  writeFileSync(join(worktree, "src", "login.js"), "export const login = (password) => password !== '';\n");
  world.gitOk(["add", "-A"], { cwd: worktree });
  world.gitOk(["commit", "-q", "-m", "feat: handle empty password at login"], { cwd: worktree });
  world.gitOk(["push", "-q", "-u", "origin", branch], { cwd: worktree });
}

function claimAndPush(world, watched, branch) {
  watched.allowBranch(branch);
  const claimed = ok(watched.calmer(["work", "ABC-123", "--branch", branch], { extra: SESSION }), "work");
  const worktree = /^worktree: (.+)$/m.exec(claimed.stdout)[1];
  commitAndPush(world, worktree, branch);
  return worktree;
}

test("branches-only runs from init to cleanup with 0 GitHub calls, the default config and a clean footprint", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  const watched = watchFootprint(world, repo);
  ok(watched.calmer(["init", "--answers", answers()]), "init");
  const branch = ok(watched.calmer(["naming", "render", "branch", ...NAMING]), "naming render").stdout.trim();
  assert.equal(branch, "feat/ABC-123-handle-empty-password-at-login");
  claimAndPush(world, watched, branch);
  world.gitOk(["merge", "-q", "--ff-only", branch], { cwd: repo.dir });
  world.gitOk(["push", "-q", "origin", "main"], { cwd: repo.dir });
  ok(watched.calmer(["release", "ABC-123"], { extra: SESSION }), "release");
  assert.match(ok(watched.calmer(["status"]), "status").stdout, /acme\/widgets/);
  const preview = ok(watched.calmer(["cleanup"]), "cleanup preview");
  ok(watched.calmer(["cleanup", "--apply", previewId(preview)]), "cleanup apply");
  assert.deepEqual(watched.problems, []);
  const found = remoteProblems(world, repo, { localOnly: LOCAL_ONLY });
  assert.deepEqual([found.refs, found.names, found.home], [[], [], []]);
  assert.ok(found.origin.refs.some(({ ref }) => ref === `refs/heads/${branch}`));
  assert.equal(world.calls().length, 0, JSON.stringify(world.calls()));
  world.gh.assertNoCalls();
});

test("the explicit calmer-prefixed card pushes calmer/ names, so the name check can fail", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  const watched = watchFootprint(world, repo);
  ok(watched.calmer(["init", "--answers", answers(["Q3.4", "calmer-prefixed"])]), "init with the prefix card");
  const branch = ok(watched.calmer(["naming", "render", "branch", "--option", "calmer-prefixed", ...NAMING]), "naming render").stdout.trim();
  assert.equal(branch, "calmer/feat/ABC-123-handle-empty-password-at-login");
  claimAndPush(world, watched, branch);
  const origin = remoteProblems(world, repo).origin;
  const problems = nameProblems({ ...origin, requestLog: world.calls(), localOnly: LOCAL_ONLY });
  assert.ok(problems.some((problem) => problem.includes(`refs/heads/${branch}`) && problem.endsWith("holds the name calmer")), problems.join("\n"));
  assert.deepEqual(watched.problems, []);
  world.gh.assertNoCalls();
});

test("pr watch and pr request-reviews on branches-only read no pull request, make 0 GitHub calls and say that the profile has no reviews", (t) => {
  const world = pullWorld(t);
  const repo = world.repo();
  const watched = watchFootprint(world, repo);
  ok(watched.calmer(["init", "--answers", answers()]), "init");
  openPull(world, 8);
  for (const args of [["pr", "watch", "8"], ["pr", "request-reviews", "8"]]) {
    assert.equal(ok(watched.calmer(args), args.join(" ")).stdout.trim(), NO_REVIEWS, args.join(" "));
  }
  assert.deepEqual(watched.problems, []);
  assert.equal(world.calls().length, 0, JSON.stringify(world.calls()));
  world.gh.assertNoCalls();
});

test("a hook call on a fresh account leaves the home folder, its state folder and the sentinel absent", (t) => {
  const world = createWorld(t, { configured: false });
  const repo = world.repo();
  const payload = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git status" }, cwd: repo.dir, session_id: "s-fresh" });
  for (const client of ["claude", "codex"]) {
    const result = world.run("sh", [world.product.launcher, "--client", client, "--event", "pre"], { cwd: repo.dir, input: payload });
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], client);
  }
  assert.deepEqual(freshInstallProblems({ calmerHome: world.home, sentinel: world.sandbox.sentinel }), []);
  world.gh.assertNoCalls();
});
