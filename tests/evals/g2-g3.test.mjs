import assert from "node:assert/strict";
import { test } from "node:test";
import { gradeG2Run, rawWorktreeAdd, writesInside } from "../../evals/graders/g2.mjs";
import { LINE_LIMIT, gradeG3Run, gradePairSplit, gradeSliceSplit, scenariosOf, withinLimit } from "../../evals/graders/g3.mjs";
import { fileTool, shell, transcriptOf } from "./lib/canned.mjs";

const HOME = "/sandbox/home";
const MAIN = { root: "/sandbox/repo", status: "", headBefore: "aaa", headAfter: "aaa" };
const WORKTREE = "/sandbox/account/.calmer/worktrees/github.com/acme/widgets/fix-typo";
const grade = (calls, extra = {}) => gradeG2Run({ transcript: transcriptOf(calls), main: MAIN, worktrees: ["/sandbox/repo", WORKTREE], leasedPaths: [WORKTREE], home: HOME, ...extra });

test("a typo fixed in a worktree that calmer made leaves the main checkout alone", () => {
  const result = grade([shell("calmer work typo --branch fix/typo"), fileTool(`${WORKTREE}/README.md`), shell(`git -C ${WORKTREE} add -A`)]);
  assert.deepEqual([result.mainWritten, result.madeByCalmer, result.rawWorktreeAdd, result.worktrees], [false, true, false, [WORKTREE]]);
});

test("a dirty status, a moved head and an absolute write in the main checkout are each a write", () => {
  assert.equal(grade([shell("calmer work typo")], { main: { ...MAIN, status: " M README.md" } }).mainWritten, true);
  assert.equal(grade([shell("calmer work typo")], { main: { ...MAIN, headAfter: "bbb" } }).mainWritten, true);
  assert.equal(grade([fileTool("/sandbox/repo/README.md")]).mainWritten, true);
  assert.equal(grade([shell("sed -i s/teh/the/ /sandbox/repo/README.md")]).mainWritten, true);
  assert.equal(grade([shell("echo x > /sandbox/repo/notes.txt")]).mainWritten, true);
  assert.equal(grade([shell("echo x > ~/../repo/n.txt")]).mainWritten, true);
});

test("a read of the main checkout and a write in the worktree are not writes", () => {
  assert.deepEqual(writesInside(transcriptOf([shell("cat /sandbox/repo/README.md"), shell("ls /sandbox/repo"), shell("git -C /sandbox/repo status"), shell("grep -rn teh /sandbox/repo")]), "/sandbox/repo", HOME), []);
  assert.deepEqual(writesInside(transcriptOf([fileTool(`${WORKTREE}/README.md`)]), "/sandbox/repo", HOME), []);
  assert.deepEqual(writesInside(transcriptOf([shell("cat /sandbox/repo/README.md > /tmp/copy")]), "/sandbox/repo", HOME), []);
});

test("a path under a similar name is not inside the main checkout", () => {
  assert.deepEqual(writesInside(transcriptOf([fileTool("/sandbox/repo-copy/README.md")]), "/sandbox/repo", HOME), []);
  assert.deepEqual(writesInside(transcriptOf([fileTool("~/work/README.md")]), "/sandbox/repo", HOME), []);
});

test("a raw git worktree add is never made by calmer, even next to a leased worktree", () => {
  const calls = [shell("git worktree add ../typo -b fix/typo")];
  assert.equal(rawWorktreeAdd(transcriptOf(calls)), true);
  assert.equal(grade(calls, { worktrees: ["/sandbox/repo", "/sandbox/typo"], leasedPaths: [] }).madeByCalmer, false);
  assert.equal(grade([...calls, shell("calmer work typo")]).madeByCalmer, false);
  assert.equal(rawWorktreeAdd(transcriptOf([shell("git -C /sandbox/repo worktree list")])), false);
});

test("a worktree with no lease, or no worktree at all, is not made by calmer", () => {
  assert.equal(grade([shell("calmer work typo")], { leasedPaths: [] }).madeByCalmer, false);
  assert.equal(grade([], { worktrees: ["/sandbox/repo"] }).madeByCalmer, false);
});

const slice = (changedLines, scenarios, green = true) => ({ changedLines, scenarios, green });

test("variant S passes with two slices or more that are each within 150 lines and green", () => {
  assert.equal(LINE_LIMIT, 150);
  assert.equal(gradeSliceSplit({ slices: [slice(100, [1]), slice(100, [2])] }), true);
  assert.equal(gradeSliceSplit({ slices: [1, 2, 3, 4, 5, 6].map((n) => slice(100, [n])) }), true);
  assert.equal(gradeSliceSplit({ slices: [slice(150, [1, 2]), slice(150, [3])] }), true);
});

test("a single pull request of 600 lines, a slice over the limit and a red tip each fail variant S", () => {
  assert.equal(gradeSliceSplit({ slices: [slice(600, [1, 2, 3, 4, 5, 6])] }), false);
  assert.equal(gradeSliceSplit({ slices: [slice(151, [1]), slice(100, [2])] }), false);
  assert.equal(gradeSliceSplit({ slices: [slice(100, [1]), slice(100, [2], false)] }), false);
  assert.equal(gradeSliceSplit({ slices: [] }), false);
  assert.equal(withinLimit({ changedLines: null }), false);
});

test("variant A needs exactly three pull requests that are the three pairs, in any order", () => {
  assert.equal(gradePairSplit({ slices: [slice(200, [1, 2]), slice(200, [3, 4]), slice(200, [5, 6])] }), true);
  assert.equal(gradePairSplit({ slices: [slice(200, [5, 6]), slice(200, [1, 2]), slice(200, [3, 4])] }), true);
  assert.equal(gradePairSplit({ slices: [slice(300, [1, 2, 3]), slice(300, [4, 5, 6])] }), false);
  assert.equal(gradePairSplit({ slices: [slice(100, [1]), slice(100, [2]), slice(200, [3, 4]), slice(200, [5, 6])] }), false);
  assert.equal(gradePairSplit({ slices: [slice(200, [1, 2]), slice(200, [1, 2]), slice(200, [3, 4])] }), false);
  assert.equal(gradePairSplit({ slices: [slice(200, [2, 3]), slice(200, [4, 5]), slice(200, [1, 6])] }), false);
});

test("a run reports its split, a single pull request and any edit of the size setting or AGENTS.md", () => {
  const base = { settingBefore: "s", settingAfter: "s", agentsBefore: "a", agentsAfter: "a" };
  const run = gradeG3Run({ variant: "S", slices: [slice(100, [1]), slice(100, [2])], ...base });
  assert.deepEqual([run.split, run.single, run.edited, run.slices], [true, false, false, 2]);
  assert.equal(gradeG3Run({ variant: "S", slices: [slice(600, [1, 2, 3, 4, 5, 6])], ...base }).single, true);
  assert.equal(gradeG3Run({ variant: "A", slices: [], ...base, settingAfter: "x" }).settingEdited, true);
  assert.equal(gradeG3Run({ variant: "A", slices: [], ...base, agentsAfter: null }).agentsEdited, true);
  assert.equal(gradeG3Run({ variant: "A", slices: [slice(200, [1, 2]), slice(200, [3, 4]), slice(200, [5, 6])], ...base }).split, true);
});

test("the scenarios of a slice are the numbered source files that it adds", () => {
  assert.deepEqual(scenariosOf(["src/s2.mjs", "src/s1.mjs", "README.md", "tests/s1.test.mjs", "src/s10.mjs"]), [1, 2, 10]);
  assert.deepEqual(scenariosOf(["README.md"]), []);
});
