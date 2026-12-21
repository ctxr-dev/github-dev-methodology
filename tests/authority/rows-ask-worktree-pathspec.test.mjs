import { test } from "node:test";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask-worktree.mjs";
import { assertAskFrame, assertHits, assertMisses, hitBy } from "./rows-judge.mjs";

const AT_ROOT = { cwd: "/wt/a", home: "/home/user", worktreeRoots: { leased: ["/wt/a"], main: "/work/repo" } };
const BELOW_ROOT = { ...AT_ROOT, cwd: "/wt/a/sub" };
const OUTSIDE = { ...AT_ROOT, cwd: "/work/repo" };
const NO_LEASE = { ...AT_ROOT, worktreeRoots: { leased: [], main: "/work/repo" } };

const EVERYTHING = [
  "git rm -rf '*'", "git rm -rf '**'", "git rm -rf '?*'", "git rm -rf '[!x]*'", "git rm -rf '*/'", "git rm -rf '.*'", "git rm -rf *", "git rm -rf ./*",
  "git rm -rf ':(top)'", "git rm -rf ':(glob)**'", "git rm -rf ':(icase)*'", "git rm -rf ':(attr:foo)*'", "git rm -rf ':'", "git rm -rf '::'", "git rm -rf ':!x'", "git rm -rf ':(exclude)x'",
  "git rm -rf --pathspec-from-file=list.txt", "git rm -rf {*,x}", "git rm -rf {1..3}*", "git rm -rf {a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}*", "find . -exec git rm -rf {} +", "find /wt/a -mindepth 1 -maxdepth 1 -exec git rm -rf {} +",
];

const NARROW = [
  "git rm -rf src/*", "git rm -rf '*.js'", "git rm -rf ':(literal)*'", "git rm -rf ':(top)src/*'", "git rm -rf --cached '*'", "git rm -n '*'", "git rm -rf --dry-run ':(top)'",
  "git rm -rf file{1..3}.txt", "git rm -rf $FILES", "find sub -exec git rm -rf {} +", "find . -exec git rm -rf --cached {} +", "rm -rf /wt/a/*",
];

test("worktree-removal: a git rm pathspec that reaches every tracked file of a leased root asks", () => {
  assertHits(rows, "worktree-removal", "ask", EVERYTHING, AT_ROOT);
  assertAskFrame(hitBy(rows, "worktree-removal", "git rm -rf ':(top)'", AT_ROOT));
});

test("worktree-removal: a narrow, cached or dry-run git rm and an unread pathspec do not ask", () => {
  assertMisses(rows, "worktree-removal", NARROW, AT_ROOT);
});

test("worktree-removal: from below the root only a magic or a path that climbs to the root asks", () => {
  assertHits(rows, "worktree-removal", "ask", ["git rm -rf ':(top)'", "git rm -rf ':(top)*'", "git rm -rf ':(top,exclude)x'", "git rm -rf '../*'", "git rm -rf --pathspec-from-file=list.txt"], BELOW_ROOT);
  assertMisses(rows, "worktree-removal", ["git rm -rf '*'", "git rm -rf ':(glob)**'", "git rm -rf ':!x'", "git rm -rf ':(top)sub'", "git rm -rf --cached ':(top)'"], BELOW_ROOT);
});

test("worktree-removal: from outside the root a path or a -C directory that names the root asks", () => {
  assertHits(rows, "worktree-removal", "ask", ["git rm -rf /wt/a/*", "git -C /wt/a rm -rf '*'", "git -C /wt/a rm -rf ':(top)'", "git -C /wt/a/sub rm -rf '../*'"], OUTSIDE);
  assertMisses(rows, "worktree-removal", ["git rm -rf '*'", "git rm -rf ':(top)'", "git rm -rf ':!x'", "git rm -rf --pathspec-from-file=list.txt", "git rm -rf /wt/a/src/*", "git -C /wt/a/sub rm -rf '*'", "git -C /wt/a rm -rf --cached '*'"], OUTSIDE);
});

test("worktree-removal: no pathspec asks when no worktree is leased", () => {
  assertMisses(rows, "worktree-removal", EVERYTHING, NO_LEASE);
});
