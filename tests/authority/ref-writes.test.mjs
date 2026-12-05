import assert from "node:assert/strict";
import { test } from "node:test";
import { BRANCH_PREFIX, PIN_PREFIX, refWrites } from "../../plugins/calmer/skills/calmer/scripts/core/authority/ref-writes.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const EMPTY = { stdin: false, allBranches: false, writes: [] };
const gitCommand = (text) => unwrap(text, {}).units[0].call.segments.flatMap((segment) => segment.commands).find((command) => command.tool === "git");
const plan = (text) => {
  const command = gitCommand(text);
  return command === undefined ? EMPTY : refWrites(command);
};
const refs = (text) => plan(text).writes.map((entry) => [entry.ref, entry.value, entry.deleted]);
const heads = (name) => `${BRANCH_PREFIX}${name}`;

test("the two namespaces are the ones of the spec", () => {
  assert.equal(BRANCH_PREFIX, "refs/heads/");
  assert.equal(PIN_PREFIX, "refs/calmer/pruned/");
});

test("every force-delete form of the table deletes the named branch", () => {
  const forms = ["-D b", "-d -f b", "-df b", "-fd b", "--delete --force b", "--delete --forc b", "--delete -f b", "-d --force b", "--del --force b", "--delete --for b"];
  for (const form of forms) assert.deepEqual(refs(`git branch ${form}`), [[heads("b"), null, true]], form);
});

test("several names and a -C directory are read", () => {
  assert.deepEqual(refs("git branch -D a b"), [[heads("a"), null, true], [heads("b"), null, true]]);
  const command = gitCommand("git -C /some/dir branch -D b");
  assert.deepEqual(command.global.dirs.map((word) => word.value), ["/some/dir"]);
  assert.deepEqual(refWrites(command).writes.map((entry) => entry.ref), [heads("b")]);
});

test("a delete without force, a read and a creation write nothing", () => {
  for (const text of ["git branch -d b", "git branch --delete b", "git branch -r", "git branch -a", "git branch --list", "git branch b2", "git branch b2 main", "git branch -m b c", "git branch --move b c", "git branch -c a b", "git branch --copy a b", "git branch -Dr origin/x", "git branch -r -D origin/x", "git branch -d $B", 'git branch -d "$B"']) {
    assert.deepEqual(refs(text), [], text);
  }
});

test("a forced move or copy overwrites its last operand with the branch of its first", () => {
  for (const text of ["git branch -M a b", "git branch -C a b", "git branch --copy --force a b", "git branch --move --force a b", "git branch -m -f a b", "git branch --cop --force a b"]) {
    assert.deepEqual(refs(text), [[heads("b"), heads("a"), false]], text);
  }
});

test("a single operand of a forced move or copy takes the value of HEAD", () => {
  assert.deepEqual(refs("git branch -M b"), [[heads("b"), "HEAD", false]]);
  assert.deepEqual(refs("git branch -C b"), [[heads("b"), "HEAD", false]]);
  assert.deepEqual(refs("git branch -M"), []);
});

test("branch -f overwrites the branch with the start point or HEAD and an unknown start point stays unknown", () => {
  for (const text of ["git branch -f b abc", "git branch --force b abc", "git branch --forc b abc"]) assert.deepEqual(refs(text), [[heads("b"), "abc", false]], text);
  assert.deepEqual(refs("git branch -f b"), [[heads("b"), "HEAD", false]]);
  assert.deepEqual(refs("git branch -f b $X"), [[heads("b"), null, false]]);
  assert.deepEqual(refs('git branch -f b "$X"'), [[heads("b"), "$X", false]]);
  assert.deepEqual(refs("git branch -f"), []);
});

test("--delete-merged deletes branches that the text does not name, and a dry run deletes none", () => {
  assert.equal(plan("git branch --delete-merged origin/main").allBranches, true);
  assert.equal(plan("git branch --delete-merged").allBranches, true);
  assert.equal(plan("git branch --delete-merged origin/main --dry-run").allBranches, false);
  assert.equal(plan("git branch --list").allBranches, false);
});

test("update-ref writes, deletes and reads its batch input as a question", () => {
  assert.deepEqual(refs("git update-ref -d refs/heads/b"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git update-ref -d refs/heads/b abc"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git update-ref refs/heads/b abc"), [[heads("b"), "abc", false]]);
  assert.deepEqual(refs("git update-ref -m why refs/heads/b abc old"), [[heads("b"), "abc", false]]);
  assert.deepEqual(refs("git update-ref --no-deref refs/heads/b abc"), [[heads("b"), "abc", false]]);
  assert.deepEqual(refs("git update-ref refs/heads/b"), []);
  assert.equal(plan("git update-ref --stdin").stdin, true);
  assert.equal(plan("git update-ref --stdin -z").stdin, true);
  assert.equal(plan("git update-ref refs/heads/b abc").stdin, false);
});

test("symbolic-ref writes and deletes a name and reads nothing else", () => {
  assert.deepEqual(refs("git symbolic-ref refs/heads/b refs/heads/a"), [[heads("b"), "refs/heads/a", false]]);
  assert.deepEqual(refs("git symbolic-ref -m why refs/heads/b refs/heads/a"), [[heads("b"), "refs/heads/a", false]]);
  assert.deepEqual(refs("git symbolic-ref -d refs/heads/b"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git symbolic-ref --delete refs/heads/b"), [[heads("b"), null, true]]);
  for (const text of ["git symbolic-ref HEAD", "git symbolic-ref --short HEAD", "git symbolic-ref -q refs/heads/b", "git symbolic-ref"]) assert.deepEqual(refs(text), [], text);
});

test("push to the dot repository deletes or overwrites a branch and push elsewhere does not", () => {
  assert.deepEqual(refs("git push . :b"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git push . :refs/heads/b"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git push . abc:b"), [[heads("b"), "abc", false]]);
  assert.deepEqual(refs("git push . +abc:refs/heads/b"), [[heads("b"), "abc", false]]);
  assert.deepEqual(refs("git push --delete . b"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git push -d . b"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git push . :b :c"), [[heads("b"), null, true], [heads("c"), null, true]]);
  for (const text of ["git push origin :b", "git push origin abc:b", "git push --delete origin b", "git push . b", "git push .", "git push", "git push . abc:"]) assert.deepEqual(refs(text), [], text);
});

test("a fetch overwrites a branch only with a forced refspec or the force option, and the value is not known before it runs", () => {
  assert.deepEqual(refs("git fetch origin +x:b"), [[heads("b"), null, false]]);
  assert.deepEqual(refs("git fetch . +main:feat"), [[heads("feat"), null, false]]);
  assert.deepEqual(refs("git fetch origin +refs/heads/other:refs/heads/feat"), [[heads("feat"), null, false]]);
  assert.deepEqual(refs("git fetch origin +x:b +y:c"), [[heads("b"), null, false], [heads("c"), null, false]]);
  for (const text of ["git fetch origin x:b", "git fetch origin", "git fetch", "git fetch --all", "git fetch origin main", "git fetch origin +x:"]) assert.deepEqual(refs(text), [], text);
});

test("the force option forces every refspec of a fetch and of a pull, and a pull reads its refspecs like a fetch", () => {
  for (const verb of ["fetch", "pull"]) {
    for (const option of ["-f", "--force", "--forc", "-pf"]) assert.deepEqual(refs(`git ${verb} ${option} origin x:b`), [[heads("b"), null, false]], `${verb} ${option}`);
    assert.deepEqual(refs(`git ${verb} -f origin x:b y:c`), [[heads("b"), null, false], [heads("c"), null, false]], verb);
    assert.deepEqual(refs(`git ${verb} origin +x:b`), [[heads("b"), null, false]], verb);
    assert.deepEqual(refs(`git ${verb} -f origin x:$B`), [[null, null, false]], verb);
    for (const text of ["origin x:b", "--no-force origin x:b", "-f origin x", "-f origin x:", "-f origin", "-f", "-p origin x:b"]) assert.deepEqual(refs(`git ${verb} ${text}`), [], `${verb} ${text}`);
  }
});

test("a forced refspec whose destination is a pattern can overwrite every branch, and one that stays outside the branches cannot", () => {
  for (const text of ["git fetch origin '+refs/heads/*:refs/heads/*'", "git fetch -f origin 'refs/heads/*:refs/heads/*'", "git pull origin '+x*:b*'", "git pull --force origin 'x*:refs/heads/b*'", "git push . '+refs/heads/*:refs/heads/*'", "git push . 'a*:b*'"]) {
    assert.deepEqual(plan(text), { stdin: false, allBranches: true, writes: [] }, text);
  }
  for (const text of ["git fetch origin '+refs/heads/*:refs/remotes/origin/*'", "git fetch origin 'refs/heads/*:refs/heads/*'", "git fetch -f origin 'refs/heads/*'", "git push . 'refs/tags/*:refs/tags/*'"]) assert.equal(plan(text).allBranches, false, text);
});

test("a word that the shell builds in the place of a target is an unknown target", () => {
  assert.deepEqual(refs("git branch -D $B"), [[null, null, true]]);
  assert.deepEqual(refs("git branch -D feat-*"), [[null, null, true]]);
  assert.deepEqual(refs("git update-ref -d $R"), [[null, null, true]]);
  assert.deepEqual(refs("git push . :$B"), [[null, null, false]]);
  assert.deepEqual(refs("git push . $S"), [[null, null, false]]);
  assert.deepEqual(refs("git fetch origin +x:$B"), [[null, null, false]]);
  assert.deepEqual(refs("git fetch origin +$S"), [[null, null, false]]);
  assert.deepEqual(refs("git update-ref refs/heads/b $(git rev-parse HEAD)"), [[heads("b"), null, false]]);
  assert.deepEqual(refs('git update-ref refs/heads/b "$(git rev-parse HEAD)"'), [[heads("b"), null, false]]);
});

test("a double-quoted variable is a plain operand that stands for the text it spells", () => {
  assert.deepEqual(refs('git branch -D "$B"'), [[heads("$B"), null, true]]);
  assert.deepEqual(refs('git branch -M "$A" b'), [[heads("b"), heads("$A"), false]]);
  assert.deepEqual(refs('git branch -M a "$B"'), [[heads("$B"), heads("a"), false]]);
  assert.deepEqual(refs('git update-ref -d "$R"'), [["$R", null, true]]);
  assert.deepEqual(refs('git update-ref refs/heads/b "$V"'), [[heads("b"), "$V", false]]);
  assert.deepEqual(refs('git fetch origin "+x:$B"'), [[heads("$B"), null, false]]);
});

test("a double-quoted substitution is unreadable and an unknown target like an unquoted word", () => {
  assert.deepEqual(refs('git branch -D "$(git rev-parse HEAD)"'), [[null, null, true]]);
  assert.deepEqual(refs('git branch -D "${B}"'), [[null, null, true]]);
  assert.deepEqual(refs('git update-ref refs/heads/b "$(git rev-parse HEAD)"'), [[heads("b"), null, false]]);
});

test("an unreadable word that stands where no target stands is not read", () => {
  for (const text of ["git fetch origin $S", "git fetch origin $S:$D", "git fetch $R", "git branch $F b", "git branch --contains $SHA", "git push origin :$B", "git update-ref"]) assert.deepEqual(refs(text), [], text);
});

test("a renamed copy of git is read the same way", () => {
  assert.deepEqual(refs("./g branch -D b"), [[heads("b"), null, true]]);
});

test("the forms that the row does not match write nothing", () => {
  const texts = ["rm -rf node_modules", "git pull --ff-only", "git merge --abort", "git merge --no-commit", "git rebase main b", "git rebase main", "git checkout -B b main", "git switch -C b main", "git reset --hard", "git reflog expire --all", "git gc --prune=now", "git status", "git branch --show-current", "echo git branch -D b"];
  for (const text of texts) assert.deepEqual(plan(text), EMPTY, text);
});

test("a ref outside the two namespaces is reported as it is and left to the row to ignore", () => {
  assert.deepEqual(refs("git update-ref HEAD abc"), [["HEAD", "abc", false]]);
  assert.deepEqual(refs("git update-ref heads/b abc"), [["heads/b", "abc", false]]);
});

test("a command that is not git has no plan", () => {
  assert.deepEqual(refWrites({ tool: "gh", verb: null }), EMPTY);
  assert.deepEqual(refWrites({ tool: "git", verb: null }), EMPTY);
});

test("a call with no operand writes nothing, and a fetch takes its first operand for the remote", () => {
  for (const text of ["git update-ref", "git update-ref -d", "git symbolic-ref", "git symbolic-ref -d", "git fetch +x:b", "git push .", "git push . :", "git branch -D", "git branch -f", "git branch -M"]) assert.deepEqual(refs(text), [], text);
});

test("symbolic-ref deletes the ref that it names in the short and the long spelling", () => {
  assert.deepEqual(refs("git symbolic-ref -d refs/heads/b"), [[heads("b"), null, true]]);
  assert.deepEqual(refs("git symbolic-ref --delete refs/heads/b"), [[heads("b"), null, true]]);
});

test("a reading of another tool has no plan even when its words look like a git branch call", () => {
  const word = (value) => ({ value, unreadable: false, quotedVariable: false });
  const lookalike = { verb: "branch", options: [{ names: ["force"], letter: "f" }, { names: [], letter: "D" }], operands: [word("b")], global: { dirs: [] } };
  for (const tool of ["gh", "calmer"]) assert.deepEqual(refWrites({ tool, ...lookalike }), EMPTY, tool);
  assert.equal(refWrites({ tool: "git", ...lookalike }).writes.length, 1);
});
