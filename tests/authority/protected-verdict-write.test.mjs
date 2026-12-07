import assert from "node:assert/strict";
import { test } from "node:test";
import { REASON_MAX, TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reason-text.mjs";
import { allOf, hitOf, outcomeOf, outcomes, rulesOf, verdictOf } from "./protected-verdict-lib.mjs";

const DENIED = ["rm -rf ~/.calmer", "mv ~/.calmer.configured /tmp/x", "cp /tmp/x ~/.calmer/", "rm -rf ~/.calm*", "chmod -R 700 ~", "find ~ -maxdepth 0 -name .calmer.configured -delete", "rsync -a --delete /tmp/empty/ ~/.calmer/"];
const ASKED = ["rm ~/.calmer/config.json", "mv ~/.calmer/state/node-path /tmp/x", "mv ~/.calmer/config.json /tmp/x", "rm -rf ~/.calmer/state/records"];
const WORKTREES_ROOT = ["rm -rf ~/.calmer/worktrees", "rm -rf ~/.calmer/wor*", "mv ~/.calmer/worktrees /tmp/x", "rmdir ~/.calmer/worktrees"];
const PASSED = ["ls -R ~/.calmer", "grep -r x ~/.calmer", "cat ~/.calmer.configured", "rm ~/.calmer.configured.bak", "rm -rf ~/work/.calmer", "cat ~/.calmer/state/switch.json", "calmer config guard on", "rm ~/work/notes.txt", "chmod 600 ~/work/notes.txt", "rm src/*.js", "touch ~/.calmer/worktrees/github.com/o/r/x/src/a.ts"];

test("removal, move, replacement and copy of the sentinel, the home root or an ancestor are denied", () => {
  assert.deepEqual(outcomes(DENIED), allOf(DENIED, "deny"));
  for (const text of DENIED) assert.equal(rulesOf(text)[0], "sentinel-home-write:deny", text);
});

test("a target below the home keeps its ask by the policy row", () => {
  assert.deepEqual(outcomes(ASKED), allOf(ASKED, "ask"));
  for (const text of ASKED) assert.deepEqual(rulesOf(text), ["policy-files:ask"], text);
});

test("the worktrees folder of the home is denied by its own row and keeps the ask of the home beside it", () => {
  assert.deepEqual(outcomes(WORKTREES_ROOT), allOf(WORKTREES_ROOT, "deny"));
  for (const text of WORKTREES_ROOT) assert.deepEqual(rulesOf(text), ["worktrees-root-removal:deny", "policy-files:ask"], text);
});

test("readers, near misses and working files of a worktree pass", () => {
  assert.deepEqual(outcomes(PASSED), allOf(PASSED, "pass"));
});

test("a glob that matches the state folder is denied and the strictest row wins", () => {
  const verdict = verdictOf("rm -rf ~/.calmer/st*");
  assert.deepEqual(verdict.hits.map((hit) => `${hit.rule}:${hit.decision}`), ["sentinel-home-write:deny", "policy-files:ask"]);
  assert.deepEqual(verdict.hits[0].ids, ["state-folder"]);
  assert.equal(outcomeOf("rm -rf ~/.calmer/state"), "deny");
});

test("the state folder as a whole is denied and a file below it asks", () => {
  assert.equal(outcomeOf("mv ~/.calmer/state /tmp/x"), "deny");
  assert.equal(outcomeOf("mv ~/.calmer/state/node-path /tmp/x"), "ask");
  assert.equal(outcomeOf("echo x > ~/.calmer/state/switch.json"), "deny");
});

test("a program that the write half does not list is denied on the sentinel and the home root", () => {
  const programs = ["shred ~/.calmer.configured", "cd ~/.calmer && rm -rf *", "echo ~/.calmer.configured | xargs rm", "rg --pre ./w.sh x ~/.calmer.configured"];
  assert.deepEqual(outcomes(programs), allOf(programs, "deny"));
  const price = ["find ~/.calmer -name x", "du -sh ~/.c*", "tar czf x.tgz ~/.calmer"];
  assert.deepEqual(outcomes(price), allOf(price, "deny"));
});

test("a call of readers only passes even when it names the sentinel, and a second verb across the pipe denies", () => {
  assert.equal(outcomeOf("cat ~/.calmer.configured | wc -l"), "pass");
  assert.equal(outcomeOf("ls ~/.calmer.configured && git status"), "deny");
});

test("an ancestor matches only a verb that acts on it as a whole", () => {
  assert.equal(outcomeOf("rm -rf ~"), "deny");
  assert.equal(outcomeOf("rm -rf /"), "deny");
  assert.equal(outcomeOf("rm ~/work/notes.txt"), "pass");
  assert.equal(outcomeOf("chmod 600 ~/work/notes.txt"), "pass");
  assert.equal(outcomeOf("ls ~"), "pass");
});

test("one path that matches several ids is listed once with every id", () => {
  const hit = hitOf("rm -rf ~/.calm*", "sentinel-home-write");
  assert.deepEqual(hit.ids, ["calmer-home", "sentinel"]);
  assert.equal(verdictOf("rm -rf ~/.calm*").hits.filter((entry) => entry.rule === "sentinel-home-write").length, 1);
});

test("every write verb of the list is judged on the paths it changes", () => {
  const writes = ["rmdir ~/.calmer/x", "unlink ~/.calmer/x", "trash ~/.calmer/x", "chown me ~/.calmer/x", "ln -s /tmp/x ~/.calmer/x", "truncate -s 0 ~/.calmer/x", "tee ~/.calmer/x", "dd of=~/.calmer/x", "install a ~/.calmer/x", "sed -i s/a/b/ ~/.calmer/x", "perl -pi -e 1 ~/.calmer/x", "find ~/.calmer/repos -name x -delete", "cp -t ~/.calmer/x a", "cp --target-directory=~/.calmer/x a", "mv a ~/.calmer/x", "rsync a ~/.calmer/x"];
  for (const text of writes) assert.notEqual(outcomeOf(text), "pass", text);
});

test("a write argument that cannot be resolved asks", () => {
  for (const text of ["rm -rf $X", "rm $(ls)", "rm `ls`", "rm -rf ${X:-y}"]) assert.ok(rulesOf(text).includes("write-argument-unresolved:ask"), text);
  assert.ok(!rulesOf("rm -rf ~/work/notes.txt").includes("write-argument-unresolved:ask"));
});

test("a hit names its unit and its protected ids, and a deny reason closes with the terminal line within the cap", () => {
  const [denied] = verdictOf("rm -rf ~/.calmer").hits;
  assert.equal(denied.unit, 0);
  assert.deepEqual(denied.ids, ["calmer-home"]);
  assert.ok(denied.reason.length <= REASON_MAX);
  assert.ok(denied.reason.endsWith(`${TERMINAL_LINE}.`));
  assert.ok(denied.reason.startsWith("sentinel-home-write: "));
  const [asked] = verdictOf("rm ~/.calmer/config.json").hits;
  assert.equal(typeof asked.action, "string");
  assert.ok(asked.reason.length <= REASON_MAX);
});

test("a command inside a nested shell is a unit of its own and the hit names that unit", () => {
  const verdict = verdictOf("bash -c 'rm -rf ~/.calmer'");
  assert.ok(verdict.hits.some((hit) => hit.rule === "sentinel-home-write" && hit.unit === 1));
  assert.equal(outcomeOf("sh -c 'ls'"), "pass");
});
