import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, exits, ok, previewId } from "./lib/cli.mjs";
import { SESSIONS, branchExists, claim, commitIn, expectNoSecondWorktree, leaseSession, mergedHeld, pinsOf, readChain, registered, worktreeFolders, worktreeOf } from "./lib/worktree-kit.mjs";
import { createWorld } from "./lib/world.mjs";

const SESSION_A = SESSIONS.claude("sess-A");
const SESSION_B = SESSIONS.omp("omp-B");
const LOSER_MESSAGE = /is held by|changed while this command ran|exists and is not a worktree|is checked out in/;
const summary = (result) => `exit ${result.status}: ${result.stdout}${result.stderr}`;
const processAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

function activated(t) {
  const world = createWorld(t);
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init");
  return { world, repo };
}

function prunedAfterKill(t, kill) {
  const { world, repo } = activated(t);
  const key = "PRUNE-1";
  const branch = "feat/PRUNE-1-done";
  const merged = mergedHeld(world, repo, { key, branch, session: SESSION_A });
  const preview = ok(world.calmer(["cleanup"], { cwd: repo.dir, extra: SESSION_A }), "cleanup preview");
  const killed = world.calmer(["cleanup", "--apply", previewId(preview)], { cwd: repo.dir, extra: { ...SESSION_A, ...world.killAfter(kill) } });
  assert.deepEqual([killed.status, killed.signal], [null, "SIGKILL"], summary(killed));
  assert.equal(readChain(world, key).head.state, "pruning");
  return { world, repo, key, branch, ...merged };
}

const repair = (world, repo) => ok(world.calmer(["worktrees", "repair"], { cwd: repo.dir, extra: SESSION_A }), "worktrees repair");

test("six sessions race for one key through work and worktrees add: one wins, the others write nothing and one worktree exists", async (t) => {
  const { world, repo } = activated(t);
  const branch = "feat/RACE-1-login";
  const racers = Array.from({ length: 6 }, (_, index) => ({ id: `race-${index}`, args: index % 2 === 0 ? ["work", "RACE-1", "--branch", branch] : ["worktrees", "add", branch, "--key", "RACE-1"] }));
  const results = await Promise.all(racers.map(({ id, args }) => world.calmerAsync(args, { cwd: repo.dir, extra: SESSIONS.claude(id) })));
  const winners = results.filter((result) => result.status === 0);
  assert.equal(winners.length, 1, results.map(summary).join("\n"));
  for (const loser of results.filter((result) => result.status !== 0)) {
    assert.ok([1, 4, 5].includes(loser.status), summary(loser));
    assert.match(loser.stdout + loser.stderr, LOSER_MESSAGE, summary(loser));
  }
  const chain = readChain(world, "RACE-1");
  assert.deepEqual(chain.states, ["1:creating", "2:held"]);
  assert.equal(chain.head.session_id, leaseSession(winners[0]));
  assert.deepEqual(chain.aside, []);
  const path = worktreeOf(winners[0]);
  expectNoSecondWorktree(world, repo, { branch, path });
  assert.deepEqual(worktreeFolders(world), ["feat-RACE-1-login"]);
  assert.equal(registered(world, repo.dir).find((item) => item.path === path).lockReason, "calmer key=RACE-1");
});

test("release is the handoff: there is no handoff command, and another client takes the released work in the same folder without a question", (t) => {
  const { world, repo } = activated(t);
  const missing = exits(world.calmer(["handoff", "HAND-1"], { cwd: repo.dir }), 2, "calmer handoff");
  assert.match(missing.stderr, /unknown command "handoff"/);
  assert.doesNotMatch(ok(world.calmer(["--help"], { cwd: repo.dir }), "calmer --help").stdout, /handoff/i);
  const tree = claim(world, repo, { key: "HAND-1", branch: "feat/HAND-1-note", session: SESSION_A });
  commitIn(world, tree, { file: "note.txt", text: "wip\n", message: "wip: note" });
  assert.match(ok(world.calmer(["release", "HAND-1"], { cwd: repo.dir, extra: SESSION_A }), "release").stdout, /released HAND-1 and unlocked its worktree/);
  assert.equal(registered(world, repo.dir).find((item) => item.path === tree).locked, false);
  const taken = ok(world.calmer(["work", "HAND-1"], { cwd: repo.dir, extra: SESSION_B }), "work by the next session");
  assert.match(taken.stdout, /lease: HAND-1 held by omp session omp-B/);
  assert.doesNotMatch(taken.stdout, /adopt/);
  assert.equal(worktreeOf(taken), tree);
  assert.equal(readFileSync(join(tree, "note.txt"), "utf8"), "wip\n");
  assert.deepEqual(readChain(world, "HAND-1").states, ["1:creating", "2:held", "3:released", "4:creating", "5:held"]);
  assert.equal(registered(world, repo.dir).find((item) => item.path === tree).lockReason, "calmer key=HAND-1");
  const old = exits(world.calmer(["release", "HAND-1"], { cwd: repo.dir, extra: SESSION_A }), 4, "the old holder releases again");
  assert.match(old.stdout, /held by omp session omp-B: only that session releases it/);
});

test("a held lease is taken only after one question: a stale epoch is refused, --confirm takes it and warns, and a released lease is taken silently", (t) => {
  const { world, repo } = activated(t);
  claim(world, repo, { key: "HAND-2", branch: "feat/HAND-2-take", session: SESSION_A });
  const before = readChain(world, "HAND-2").states;
  const asked = exits(world.calmer(["adopt", "HAND-2"], { cwd: repo.dir, extra: SESSION_B }), 4, "adopt asks once");
  assert.match(asked.stdout, /adopt HAND-2\? another client \(claude\) holds it/);
  assert.match(asked.stdout, /HEAD [0-9a-f]+, ahead 0, behind 0, 0 dirty files/);
  assert.match(asked.stdout, /nothing changed/);
  assert.deepEqual(readChain(world, "HAND-2").states, before);
  const stale = exits(world.calmer(["adopt", "HAND-2", "--epoch", "1", "--confirm"], { cwd: repo.dir, extra: SESSION_B }), 5, "adopt with a stale epoch");
  assert.match(stale.stdout + stale.stderr, /changed while this command ran, so nothing was written/);
  assert.deepEqual(readChain(world, "HAND-2").states, before);
  const taken = ok(world.calmer(["adopt", "HAND-2", "--epoch", "2", "--confirm"], { cwd: repo.dir, extra: SESSION_B }), "adopt --confirm");
  assert.match(taken.stdout, /lease: HAND-2 held by omp session omp-B/);
  assert.match(taken.stdout, /the previous session may still be running/);
  assert.deepEqual(readChain(world, "HAND-2").states, [...before, "3:held"]);
  exits(world.calmer(["release", "HAND-2"], { cwd: repo.dir, extra: SESSION_A }), 4, "the old holder releases");
  const same = ok(world.calmer(["adopt", "HAND-2"], { cwd: repo.dir, extra: SESSION_B }), "the same session adopts");
  assert.doesNotMatch(same.stdout, /adopt HAND-2\?/);
  ok(world.calmer(["release", "HAND-2"], { cwd: repo.dir, extra: SESSION_B }), "release");
  const silent = ok(world.calmer(["adopt", "HAND-2"], { cwd: repo.dir, extra: SESSIONS.codex("codex-C") }), "adopt of a released lease");
  assert.doesNotMatch(silent.stdout, /adopt HAND-2\?|may still be running/);
  assert.match(silent.stdout, /held by codex session codex-C/);
});

test("a create killed after its first write is repaired: the record is quarantined, one worktree remains and adopt completes the state", (t) => {
  const { world, repo } = activated(t);
  const branch = "feat/KILL-2-create";
  const killed = world.calmer(["work", "KILL-2", "--branch", branch], { cwd: repo.dir, extra: { ...SESSION_A, ...world.killAfter("worktree add") } });
  assert.deepEqual([killed.status, killed.signal], [null, "SIGKILL"], summary(killed));
  const stuck = readChain(world, "KILL-2");
  assert.deepEqual(stuck.states, ["1:creating"]);
  assert.equal(processAlive(stuck.head.creator_pid), false, "the creator is gone");
  const [tree] = registered(world, repo.dir).filter((item) => item.branch === branch);
  assert.equal(tree.lockReason, "calmer key=KILL-2");
  const repaired = repair(world, repo);
  assert.match(repaired.stdout, /KILL-2: a creating record whose creator is gone was quarantined/);
  assert.ok(repaired.stdout.includes(`untracked: ${tree.path}`), repaired.stdout);
  const after = readChain(world, "KILL-2");
  assert.deepEqual([after.states, after.aside.length], [[], 1]);
  assert.match(after.aside[0], /^1\.json\.abandoned-[0-9a-f]{8}$/);
  const listed = ok(world.calmer(["worktrees", "list"], { cwd: repo.dir, extra: SESSION_A }), "worktrees list").stdout;
  assert.match(listed, new RegExp(`untracked worktrees:\\n  ${branch} ${tree.path}`));
  const asked = exits(world.calmer(["adopt", "KILL-2"], { cwd: repo.dir, extra: SESSION_A }), 4, "adopt asks about the untracked worktree");
  assert.match(asked.stdout, /no lease exists for this worktree yet/);
  const taken = ok(world.calmer(["adopt", "KILL-2", "--confirm"], { cwd: repo.dir, extra: SESSION_A }), "adopt --confirm");
  assert.match(taken.stdout, /lease: KILL-2 held by claude session sess-A/);
  assert.deepEqual(readChain(world, "KILL-2").states, ["1:held"]);
  expectNoSecondWorktree(world, repo, { branch, path: tree.path });
});

test("a create killed before git added its worktree is repaired: the record is quarantined and the next work makes the one worktree", (t) => {
  const { world, repo } = activated(t);
  const branch = "feat/KILL-3-early";
  world.gitOk(["branch", branch], { cwd: repo.dir });
  const killed = world.calmer(["work", "KILL-3", "--branch", branch], { cwd: repo.dir, extra: { ...SESSION_A, ...world.killAfter(`rev-parse --verify --quiet refs/heads/${branch}`) } });
  assert.deepEqual([killed.status, killed.signal], [null, "SIGKILL"], summary(killed));
  assert.deepEqual(readChain(world, "KILL-3").states, ["1:creating"]);
  assert.equal(registered(world, repo.dir).length, 1);
  const repaired = repair(world, repo);
  assert.match(repaired.stdout, /KILL-3: a creating record whose creator is gone was quarantined/);
  assert.doesNotMatch(repaired.stdout, /untracked:/);
  const taken = ok(world.calmer(["work", "KILL-3", "--branch", branch], { cwd: repo.dir, extra: SESSION_A }), "work again");
  assert.deepEqual(readChain(world, "KILL-3").states, ["1:creating", "2:held"]);
  expectNoSecondWorktree(world, repo, { branch, path: worktreeOf(taken) });
});

test("a prune killed right after its pin is undone: the worktree is locked again, nothing is lost and the next prune pins again", (t) => {
  const { world, repo, key, branch, tree, tip } = prunedAfterKill(t, "update-ref");
  assert.deepEqual(pinsOf(world, repo.dir, branch).map((pin) => pin.sha), [tip]);
  assert.equal(registered(world, repo.dir).find((item) => item.path === tree).locked, true);
  assert.match(repair(world, repo).stdout, /PRUNE-1: a prune that never got past the pin was undone and the worktree is locked again/);
  assert.deepEqual(readChain(world, key).states, ["1:creating", "2:held", "3:pruning", "4:held"]);
  expectNoSecondWorktree(world, repo, { branch, path: tree });
  assert.equal(registered(world, repo.dir).find((item) => item.path === tree).lockReason, "calmer key=PRUNE-1");
  assert.equal(readFileSync(join(tree, "PRUNE-1.txt"), "utf8"), "work\n");
  const again = ok(world.calmer(["cleanup"], { cwd: repo.dir, extra: SESSION_A }), "cleanup preview after the repair");
  ok(world.calmer(["cleanup", "--apply", previewId(again)], { cwd: repo.dir, extra: SESSION_A }), "cleanup apply after the repair");
  const pins = pinsOf(world, repo.dir, branch);
  assert.equal(pins.length, 2);
  assert.equal(new Set(pins.map((pin) => pin.ref)).size, 2);
  assert.deepEqual(pins.map((pin) => pin.sha), [tip, tip]);
  assert.deepEqual([existsSync(tree), branchExists(world, repo.dir, branch), readChain(world, key).head.state], [false, false, "released"]);
});

test("a prune killed after the removal is finished from its pin: the branch goes, the pin keeps the commits and the lease is released", (t) => {
  const { world, repo, key, branch, tree, tip } = prunedAfterKill(t, "worktree remove");
  assert.equal(existsSync(tree), false);
  assert.equal(branchExists(world, repo.dir, branch), true);
  const [pin] = pinsOf(world, repo.dir, branch);
  assert.equal(pin.sha, tip);
  assert.match(repair(world, repo).stdout, new RegExp(`PRUNE-1: the prune was finished after its pin ${pin.ref}`));
  assert.deepEqual(readChain(world, key).states, ["1:creating", "2:held", "3:pruning", "4:released"]);
  assert.equal(branchExists(world, repo.dir, branch), false);
  assert.deepEqual(pinsOf(world, repo.dir, branch), [pin]);
  assert.equal(world.gitOk(["cat-file", "-t", tip], { cwd: repo.dir }), "commit");
  assert.equal(registered(world, repo.dir).length, 1);
});

test("a prune killed after the branch delete is finished from its pin and releases the lease", (t) => {
  const { world, repo, key, branch, tip } = prunedAfterKill(t, "branch -D");
  assert.equal(branchExists(world, repo.dir, branch), false);
  assert.match(repair(world, repo).stdout, /PRUNE-1: the prune was finished after its pin refs\/calmer\/pruned\/feat\/PRUNE-1-done\//);
  assert.deepEqual(readChain(world, key).states, ["1:creating", "2:held", "3:pruning", "4:released"]);
  assert.deepEqual(pinsOf(world, repo.dir, branch).map((pin) => pin.sha), [tip]);
});

test("a prune whose branch moved after the pin keeps the branch, releases the lease and raises an alert", (t) => {
  const { world, repo, key, branch } = prunedAfterKill(t, "worktree remove");
  writeFileSync(join(repo.dir, "later.txt"), "later\n");
  world.gitOk(["add", "-A"], { cwd: repo.dir });
  world.gitOk(["commit", "-q", "-m", "later work on main"], { cwd: repo.dir });
  world.gitOk(["branch", "-f", branch, "main"], { cwd: repo.dir });
  const moved = world.gitOk(["rev-parse", branch], { cwd: repo.dir });
  const repaired = repair(world, repo);
  assert.match(repaired.stdout, /alert: PRUNE-1: the branch feat\/PRUNE-1-done moved after the pin refs\/calmer\/pruned\/feat\/PRUNE-1-done\/\S+, so it was kept/);
  assert.equal(world.gitOk(["rev-parse", branch], { cwd: repo.dir }), moved);
  assert.deepEqual(readChain(world, key).states, ["1:creating", "2:held", "3:pruning", "4:released"]);
});

test("status repairs a stuck head before it computes the table", (t) => {
  const { world, repo, key, tree } = prunedAfterKill(t, "update-ref");
  const status = ok(world.calmer(["status"], { cwd: repo.dir, extra: SESSION_A }), "status");
  assert.equal(readChain(world, key).head.state, "held", `status left the head stuck:\n${status.stdout}`);
  assert.match(status.stdout, /PRUNE-1/);
  assert.equal(registered(world, repo.dir).find((item) => item.path === tree).locked, true);
});
