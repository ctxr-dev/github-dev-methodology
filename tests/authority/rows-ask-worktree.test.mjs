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
    "git worktree move /wt/other /wt/c",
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
    "rm -rf /wt/{a,b}",
    "rm -rf /wt/a{,}",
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

const LEASED_AND_MAIN = { ...FACTS, worktreeRoots: { leased: ["/wt/a", "/wt/b", "/home/user/wt/a"], main: "/work/repo" } };

test("worktree-removal: git worktree move and remove of a leased root or a folder above it ask, however the call is spelled", () => {
  assertHits(rows, "worktree-removal", "ask", [
    "git worktree move /wt/a /wt/c",
    "git worktree move /wt/a/ /tmp/c",
    "git worktree move ../../wt/a /tmp/c",
    "git worktree move ~/wt/a /tmp/c",
    "git worktree move -f -f /x /y",
    "git worktree move --force --force /x /y",
    "git worktree move -f -f -- /x /y",
    "git -C /wt worktree move a /elsewhere/c",
    "git --no-pager worktree move /wt/a /tmp/c",
    "git -P worktree remove /wt/a",
    "git --git-dir=/work/repo/.git worktree move /wt/a /tmp/c",
    "git worktree move a /elsewhere/c",
    "git worktree move wt/a /elsewhere/c",
    "git worktree move /tmp/c /wt/a/inner",
    "git worktree move /wt /tmp/c",
    "git worktree remove /wt",
    "git worktree remove a",
    "git worktree remove -f a",
    "sh -c 'git worktree move /wt/a /tmp/c'",
  ], LEASED_AND_MAIN);
});

test("worktree-removal: a move or a removal of another folder, a folder below a lease, a computed word and a missing record pass", () => {
  assertMisses(rows, "worktree-removal", [
    "git worktree move /wt/other /wt/c",
    "git worktree move /wt/ab /tmp/c",
    "git worktree move /wt/a/sub /tmp/c",
    "git worktree move $WT /tmp/c",
    "git worktree move /wt/* /tmp/c",
    "git worktree move",
    "git worktree remove ab",
    "git worktree remove other",
    "git worktree move /tmp/c /wt/ab/inner",
  ], LEASED_AND_MAIN);
  assertMisses(rows, "worktree-removal", ["git worktree move /wt/a /wt/c", "git worktree remove a"], { ...FACTS, worktreeRoots: null });
});

test("worktree-removal: rsync with a delete option, trash, shred, unlink and a recursive chmod, chown or chgrp aimed at a leased root or a folder above it ask", () => {
  assertHits(rows, "worktree-removal", "ask", [
    "rsync -a --delete /tmp/empty/ /wt/a/",
    "rsync -a --delete-before /tmp/empty/ /wt/a",
    "rsync -a --delete-excluded /tmp/empty/ /wt/b",
    "rsync -a --del /tmp/empty/ /wt/b",
    "rsync -a --delete /tmp/empty/ /wt",
    "rsync --delete -a /tmp/empty/ ../../wt/a",
    "rsync -a /tmp/empty/ /wt/a/ --delete",
    "rsync -a --remove-source-files /wt/a/ /tmp/out/",
    "rsync -a --delete /tmp/empty/ /work/repo/",
    "trash /wt/a",
    "trash -F /wt/a",
    "trash-put /wt/a",
    "shred -u /wt/a",
    "unlink /wt/a",
    "chmod -R 000 /wt/a",
    "chmod -R 000 /wt",
    "chmod --recursive 000 /wt/a",
    "chmod -Rf 000 /wt/a",
    "chown -R root /wt/a",
    "chown -R root:staff /wt",
    "chgrp -R staff /wt/b",
    "sudo chmod -R 000 /wt/a",
    "sh -c 'trash /wt/a'",
  ], LEASED_AND_MAIN);
});

test("worktree-removal: those programs aimed at another folder, a folder below a lease, a computed word or without the delete or recursive option pass", () => {
  assertMisses(rows, "worktree-removal", [
    "rsync -a /tmp/src/ /wt/a/",
    "rsync -a --delete /tmp/empty/ /wt/other/",
    "rsync -a --delete /tmp/empty/ /wt/a/sub/",
    "rsync -a --delete /tmp/empty/ $WT",
    "rsync -a --delete /tmp/empty/ /wt/*",
    "trash /wt/other",
    "trash /wt/a/file",
    "shred -u /wt/a/file",
    "unlink /wt/a/file",
    "chmod 600 /wt/a",
    "chmod -R 600 /wt/other",
    "chown root /wt/a",
    "chmod -R 000 $WT",
    "ls /wt/a",
  ], LEASED_AND_MAIN);
  assertMisses(rows, "worktree-removal", ["rsync -a --delete /tmp/empty/ /wt/a/", "trash /wt/a", "chmod -R 000 /wt/a"], { ...FACTS, worktreeRoots: null });
});

test("worktree-removal: the g-prefixed coreutils, srm, rmtrash and gio read as their canonical program", () => {
  assertHits(rows, "worktree-removal", "ask", [
    "grm -rf /wt/a",
    "grm --recursive /wt/a",
    "srm -r /wt/a",
    "srm -rf /wt/a",
    "gmv /wt/a /tmp/c",
    "grmdir /wt/a",
    "gunlink /wt/a",
    "gshred -u /wt/a",
    "gfind /wt/a -delete",
    "gchmod -R 000 /wt/a",
    "gchown -R root /wt/a",
    "gchgrp -R wheel /wt/a",
    "rmtrash /wt/a",
    "gtrash put /wt/a",
    "gio trash /wt/a",
    "gio remove /wt/a",
    "gio remove -f /wt/b",
    "gio move /wt/a /tmp/c",
    "gio rename /wt/a x",
    "gio trash file:///wt/a",
    "/opt/homebrew/bin/grm -rf /wt/a",
    "sudo grm -rf /wt/a",
    "find /wt/a -exec grm -rf {} +",
    "gfind /wt/a -exec rm -rf {} +",
    "gfind /wt/a -execdir grm -rf {} \\;",
    "gio remove file:///wt/%61",
    "gio remove file://localhost/wt/a",
    "grm -rf /work/repo",
  ], LEASED_AND_MAIN);
  assertMisses(rows, "worktree-removal", [
    "grm -rf /wt/a/node_modules",
    "grm /wt/a",
    "srm /wt/a",
    "gmv /wt/a/file /tmp/c",
    "gchmod 644 /wt/a",
    "gchmod -R 755 /wt/a/sub",
    "gchown -R root /wt/a/sub",
    "gfind /wt/a -name x",
    "gfind /wt/a -exec rm -f {} +",
    "find /wt -exec chmod 644 {} +",
    "find /wt -exec gchmod 644 {} +",
    "gio remove file:///wt/%61/sub",
    "rmtrash /wt/a/sub",
    "gtrash put /wt/a/sub",
    "gio trash /wt/a/sub",
    "gio remove /wt/ab",
    "gio list /wt/a",
    "gio info /wt/a",
    "gio cat /wt/a",
    "gio mkdir /wt/a",
    "gio",
  ], LEASED_AND_MAIN);
});
