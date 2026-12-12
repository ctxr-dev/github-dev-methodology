import { test } from "node:test";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask-worktree.mjs";
import { FIND_EXEC, FIND_EXEC_CONTROLS, RM_CONTROLS, RM_PREFIX, RSYNC_CONTROLS, RSYNC_TRAILING_VALUE, RSYNC_UNKNOWN_OPTION } from "./fence-cases.mjs";
import { assertHits, assertMisses } from "./rows-judge.mjs";

const PATHS = { root: "/wt/a", empty: "/tmp/empty", other: "/wt/other", elsewhere: "/tmp/out", parent: "/wt", leaf: "a" };
const FACTS = { cwd: "/work/repo", home: "/home/user", worktreeRoots: { leased: ["/wt/a"], main: "/work/repo" } };

const commandsOf = (cases) => cases.map(({ command }) => command(PATHS));

test("R5-WT-2: rsync with a delete option and a valued option after the destination asks about the destination, not about the value", () => {
  assertHits(rows, "worktree-removal", "ask", commandsOf(RSYNC_TRAILING_VALUE), FACTS);
});

test("R5-WT-2: rsync with a delete option and an option that is not in the table asks when any word could be the destination", () => {
  assertHits(rows, "worktree-removal", "ask", commandsOf(RSYNC_UNKNOWN_OPTION), FACTS);
});

test("R5-WT-2: rsync whose destination is not a lease, whose value names a lease or that has no delete option passes", () => {
  assertMisses(rows, "worktree-removal", commandsOf(RSYNC_CONTROLS), FACTS);
});

test("R5-WT-2: the destination of rsync is the last operand whichever valued option comes last, and a valued option never makes a word an operand", () => {
  assertHits(rows, "worktree-removal", "ask", [
    "rsync --delete /tmp/empty/ /wt/a/ -e'ssh -p 22'",
    "rsync --delete /tmp/empty/ /wt/a/ -essh",
    "rsync --delete /tmp/empty/ /wt/a/ --exclude=foo --include bar",
    "rsync --delete /tmp/empty/ /wt/a/ -B 700 -M --foo",
    "rsync --delete -T /tmp /tmp/empty/ /wt/a/",
    "rsync --delete --partial-dir .p --link-dest /tmp/x --compare-dest /tmp/y --copy-dest /tmp/z /tmp/empty/ /wt/a/",
    "rsync --delete --log-file /tmp/l --rsync-path rsync --chmod u+x --chown a:b --port 1 --min-size 1k /tmp/empty/ /wt/a/ --files-from /dev/null",
    "rsync --dele /tmp/empty/ /wt/a/ --exclude foo",
    "rsync --remove-source-files /wt/a/ /tmp/out/ --exclude foo",
    "rsync --remov /wt/a/ /tmp/out/ --exclude foo",
  ], FACTS);
  assertMisses(rows, "worktree-removal", [
    "rsync --delete /tmp/empty/ /tmp/out/ -e /wt/a",
    "rsync --delete /tmp/empty/ /tmp/out/ --exclude /wt/a --include /wt/a",
    "rsync --delete /tmp/empty/ /tmp/out/ --files-from /wt/a",
    "rsync --delete /tmp/empty/ /tmp/out/ --temp-dir /wt/a",
  ], FACTS);
});

test("R5-WT-3: rm with a long recursive option spelled by a prefix, an ambiguous prefix or an unknown option asks about its operands", () => {
  assertHits(rows, "worktree-removal", "ask", commandsOf(RM_PREFIX), FACTS);
});

test("R5-WT-3: rm and the ownership programs with known options that do not recurse, or a folder that is not a lease, pass", () => {
  assertMisses(rows, "worktree-removal", commandsOf(RM_CONTROLS), FACTS);
});

test("R5-WT-4: find with an exec action of a removing program is judged like that program on the roots of find", () => {
  assertHits(rows, "worktree-removal", "ask", commandsOf(FIND_EXEC), FACTS);
});

test("R5-WT-4: find whose exec program does not remove the roots, or whose roots are not leases, passes", () => {
  assertMisses(rows, "worktree-removal", commandsOf(FIND_EXEC_CONTROLS), FACTS);
});

test("R5-WT-4: the roots of each find in a chain are the roots of its own exec actions", () => {
  assertHits(rows, "worktree-removal", "ask", ["find /wt/other -print; find /wt/a -exec rm -rf {} +", "cd /tmp && find /wt/a -exec rm -rf {} +"], FACTS);
  assertMisses(rows, "worktree-removal", ["find /wt/other -exec rm -rf {} + && find /wt/a -name x -print"], FACTS);
});
