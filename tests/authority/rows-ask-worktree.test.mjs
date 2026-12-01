import assert from "node:assert/strict";
import { test } from "node:test";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask-worktree.mjs";
import { assertAskFrame, assertHits, assertMisses, hitBy, judge } from "./rows-judge.mjs";

const FACTS = { cwd: "/work/repo", home: "/home/user", worktreeRoots: { leased: ["/wt/a", "/wt/b"], main: "/work/repo" } };

test("worktree-removal: a forced twice removal asks whatever the path is", () => {
  assertHits(rows, "worktree-removal", "ask", [
    "git worktree remove -f -f ../x",
    "git worktree remove --force --force /x",
    "git worktree remove -ff /x",
    "git worktree remove -f --force /x",
    "git worktree remove --forc --forc /x",
    "git -C /somewhere worktree remove -f -f x",
    "./g worktree remove -f -f x",
  ], FACTS);
  assertHits(rows, "worktree-removal", "ask", ["git worktree remove -f -f ../x"]);
});

test("worktree-removal: a removal of a leased path asks, however the path is written", () => {
  assertHits(rows, "worktree-removal", "ask", [
    "git worktree remove /wt/a",
    "git worktree remove -f /wt/b",
    "git worktree remove /wt/a/",
    "git worktree remove ../../wt/a",
    "git -C /wt worktree remove a",
    "git worktree remove ~/wt/a",
    "git worktree remove --force /wt/a",
    "sh -c 'git worktree remove /wt/a'",
  ], { ...FACTS, worktreeRoots: { leased: ["/wt/a", "/wt/b", "/home/user/wt/a"], main: "/work/repo" } });
});

test("worktree-removal: other removals, other subcommands and a missing record pass", () => {
  assertMisses(rows, "worktree-removal", [
    "git worktree remove /wt/other",
    "git worktree remove -f /wt/other",
    "git worktree remove /wt/ab",
    "git worktree remove /wt/a/sub",
    "git worktree list",
    "git worktree add ../w trunk",
    "git worktree prune",
    "git worktree move /wt/a /wt/c",
    "git worktree remove",
    "git worktree remove $WT",
    "git worktree remove /wt/*",
  ], FACTS);
  assertMisses(rows, "worktree-removal", ["git worktree remove /wt/a", "git worktree remove -f /wt/a"]);
  assertMisses(rows, "worktree-removal", ["git worktree remove /wt/a"], { ...FACTS, worktreeRoots: null });
});

test("worktree-removal: rm, rmdir and find -delete aimed at a leased root or the main checkout root ask", () => {
  assertHits(rows, "worktree-removal", "ask", [
    "rm -rf /wt/a",
    "rm -rf /wt/a/",
    "rm -fr /wt/b",
    "rm -r /wt/a",
    "rm -R /wt/a",
    "rm --recursive /wt/a",
    "rm -rf -- /wt/a",
    "rm -rf node_modules /wt/a",
    "rmdir /wt/a",
    "rmdir -p /wt/a",
    "find /wt/a -delete",
    "find /wt/a -name x -delete",
    "find -H /wt/a -delete",
    "find /wt/a /tmp/x -delete",
    "rm -rf /work/repo",
    "rm -rf .",
    "rm -rf ../repo",
    "rm -rf ~/wt/a",
    "find . -delete",
    "find -delete",
    "rm -rf /wt/a/.",
    "sudo rm -rf /wt/a",
    "sh -c 'rm -rf /wt/a'",
    "env FOO=1 rm -rf /wt/a",
  ], { ...FACTS, worktreeRoots: { leased: ["/wt/a", "/wt/b", "/home/user/wt/a"], main: "/work/repo" } });
});

test("worktree-removal: a folder below a root, a file, a glob, a computed word and a read pass", () => {
  assertMisses(rows, "worktree-removal", [
    "rm -rf node_modules",
    "rm -rf /wt/a/node_modules",
    "rm -rf /wt/a/*",
    "rm -f /wt/a",
    "rm /wt/a",
    "rmdir /wt/a/sub",
    "rm -rf /wt/ab",
    "rm -rf $WT",
    "rm -rf ${WT}",
    "rm -rf /wt/{a,b}",
    "find /wt/a -name x",
    "find /wt/a/sub -delete",
    "find /wt/a -type f -print",
    "ls /wt/a",
    "cat /wt/a",
    "echo rm -rf /wt/a",
  ], FACTS);
});

test("worktree-removal: the relative words resolve against the cwd of the payload", () => {
  assertHits(rows, "worktree-removal", "ask", ["rm -rf ."], { ...FACTS, cwd: "/wt/a" });
  assertMisses(rows, "worktree-removal", ["rm -rf ."], { ...FACTS, cwd: "/elsewhere" });
  assertHits(rows, "worktree-removal", "ask", ["rm -rf a"], { ...FACTS, cwd: "/wt" });
});

test("worktree-removal: a root that is not given is not guessed", () => {
  const none = { cwd: "/work/repo", worktreeRoots: { leased: [], main: null } };
  assertMisses(rows, "worktree-removal", ["rm -rf /wt/a", "rm -rf /work/repo", "git worktree remove /wt/a"], none);
  assertMisses(rows, "worktree-removal", ["rm -rf /wt/a"], { cwd: "/work/repo" });
});

test("the ask reason is the rule id and the slot sentence and holds nothing of the call", () => {
  const marker = "markerbranch7f3a";
  const hit = hitBy(rows, "worktree-removal", `rm -rf /wt/${marker}`, { ...FACTS, worktreeRoots: { leased: [`/wt/${marker}`], main: null } });
  assertAskFrame(hit, [marker, "/wt"]);
  assert.deepEqual(rows.map((row) => row.id), ["worktree-removal"]);
  for (const found of judge(rows, "git worktree remove -f -f x", FACTS)) assert.equal(found.decision, "ask");
});
