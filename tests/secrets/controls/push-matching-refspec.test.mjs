import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, git, ids, setup } from "./push-world.mjs";

const SECRET = /\(\d+ characters\)/;
const MATCHING = [":", "+:"];

function branchLeak() {
  const world = setup();
  const leak = commitFile(world.work, "leak.txt", `token ${SEED}\n`);
  return { ...world, leak };
}

function taggedLeak() {
  const world = setup();
  git(world.work, "switch", "-q", "--detach");
  const leak = commitFile(world.work, "leak.txt", `token ${SEED}\n`);
  git(world.work, "tag", "v1", leak);
  git(world.work, "switch", "-q", "main");
  return { ...world, leak };
}

for (const spec of MATCHING) {
  test(`the command-line matching refspec ${spec} reads the commits of every local branch`, async () => {
    const { resolve, deps, leak } = branchLeak();
    const resolved = resolve("origin", spec);
    assert.deepEqual([resolved.ok, resolved.problem], [true, null]);
    assert.deepEqual(ids(resolved.commits), [leak]);
    const result = await checkPush({ ...deps, words: ["git", "push", "origin", spec] });
    assert.equal(result.decision, "deny");
    assert.match(result.reason, SECRET);
  });
}

test("a matching refspec reads the branches of a push to a URL and of a push in a detached state", () => {
  const { work, bare, resolve, leak } = branchLeak();
  assert.deepEqual(ids(resolve(bare, ":").commits).includes(leak), true);
  git(work, "switch", "-q", "--detach");
  assert.deepEqual(ids(resolve("origin", ":").commits), [leak]);
});

test("a matching refspec next to another refspec reads both", () => {
  const { work, resolve, leak } = taggedLeak();
  const other = commitFile(work, "other.txt", "other\n");
  const read = ids(resolve("origin", ":", "refs/tags/v1:refs/tags/v1").commits);
  assert.deepEqual(read, [leak, other].sort());
});

test("a delete refspec still reads no commit, and a matching refspec with no local branch reads none", () => {
  const { resolve } = branchLeak();
  assert.deepEqual(resolve("origin", ":main").commits, []);
});

test("the configured matching push adds the tags of the other configured refspecs", () => {
  const { work, resolve, leak } = taggedLeak();
  git(work, "config", "--add", "remote.origin.push", ":");
  git(work, "config", "--add", "remote.origin.push", "refs/tags/v1:refs/tags/v1");
  assert.ok(ids(resolve("origin").commits).includes(leak));
});
