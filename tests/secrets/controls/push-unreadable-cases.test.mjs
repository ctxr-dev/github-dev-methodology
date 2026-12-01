import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { loadKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { checkPush, scanById } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readPushRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { commitFile, git, scanArgs, setup, shallowClone, texts } from "./push-world.mjs";

const unreadable = (id) => texts.pushUnreadable.replace("{id}", id);
const REFUSED = /^(too large to check here|could not read the push)[:;] run `calmer secrets scan [0-9a-f]{16}`$/;
const objectPath = (work, sha) => join(work, ".git", "objects", sha.slice(0, 2), sha.slice(2));

function watching(exec, { onRun = () => null, onStream = () => null } = {}) {
  const envs = [];
  return {
    envs,
    exec: {
      ...exec,
      run: (command, args, options) => (envs.push(options.env), onRun(command, args) ?? exec.run(command, args, options)),
      execStream: async (command, args, options) => (envs.push(options.env), (await onStream(command, args, options)) ?? exec.execStream(command, args, options)),
    },
  };
}

test("C85: a commit whose blob is gone is denied as unreadable, again with the same id, and a scan by id clears nothing until the blob is back", async () => {
  const { deps, work, home, atomic, ...world } = setup();
  commitFile(work, "kept.txt", "kept\n");
  const blob = git(work, "rev-parse", "HEAD:kept.txt");
  const saved = readFileSync(objectPath(work, blob));
  rmSync(objectPath(work, blob));
  rmSync(join(work, "kept.txt"));
  const first = await checkPush(deps);
  assert.equal(first.decision, "deny");
  assert.match(first.reason, REFUSED);
  assert.equal((await checkPush(deps)).id, first.id);
  const args = scanArgs({ ...world, work, home, atomic }, first.id);
  const failed = await scanById(args);
  assert.deepEqual([failed.exit, failed.lines], [1, [texts.scanUnreadable]]);
  assert.equal(readPushRecord({ home, atomic, key: loadKey(home), id: first.id }).record.cleared, false);
  mkdirSync(dirname(objectPath(work, blob)), { recursive: true });
  writeFileSync(objectPath(work, blob), saved);
  const done = await scanById(args);
  assert.equal(done.exit, 0);
  assert.equal(readPushRecord({ home, atomic, key: loadKey(home), id: first.id }).record.cleared, true);
});

test("C85: a stub git that prints half a part and exits 1, a stream that ends early and a rev-list that exits 1 are each denied as unreadable", async () => {
  const { deps, work, exec } = setup();
  commitFile(work, "a.txt", "clean\n");
  const half = watching(exec, { onStream: async (command, args, options) => {
    if (!args.includes("diff-tree")) return null;
    options.onChunk(Buffer.from("diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -0,0 +1,2 @@\n+clean\n"), "stdout");
    return { status: 1, stopped: false };
  } });
  const early = watching(exec, { onStream: async (command, args) => (args.includes("diff-tree") ? { status: 0, stopped: true } : null) });
  const listing = watching(exec, { onRun: (command, args) => (args[0] === "rev-list" ? { status: 1, stdout: "", stderr: "boom" } : null) });
  const ids = [];
  for (const stub of [half, early, listing]) {
    const denied = await checkPush({ ...deps, exec: stub.exec });
    assert.equal(denied.decision, "deny");
    assert.equal(denied.reason, unreadable(denied.id));
    ids.push(denied.id);
    assert.equal((await checkPush({ ...deps, exec: stub.exec })).id, denied.id);
  }
  assert.ok(ids.every((id) => /^[0-9a-f]{16}$/.test(id)));
});

test("C85: every git call of the scan holds GIT_NO_LAZY_FETCH=1 and GIT_TERMINAL_PROMPT=0", async () => {
  const { deps, work, exec } = setup();
  commitFile(work, "a.txt", "clean\n");
  const seen = watching(exec);
  assert.equal((await checkPush({ ...deps, exec: seen.exec })).decision, "allow");
  assert.ok(seen.envs.length > 5);
  for (const env of seen.envs) assert.deepEqual([env.GIT_NO_LAZY_FETCH, env.GIT_TERMINAL_PROMPT], ["1", "0"]);
});

test("C85: a clone made with --depth 1 whose push range holds the boundary commit is denied and its scan clears nothing", async () => {
  const { deps, bare, home, atomic, ...world } = setup();
  const clone = shallowClone(bare);
  commitFile(clone, "s.txt", "s\n");
  const words = ["git", "push", bare];
  const denied = await checkPush({ ...deps, cwd: clone, root: clone, words });
  assert.equal(denied.reason, unreadable(denied.id));
  assert.equal((await checkPush({ ...deps, cwd: clone, root: clone, words })).id, denied.id);
  const failed = await scanById(scanArgs({ ...world, home, atomic, work: clone }, denied.id));
  assert.equal(failed.exit, 1);
  assert.equal(readPushRecord({ home, atomic, key: loadKey(home), id: denied.id }).record.cleared, false);
});

test("C85: in a shallow clone a range that stops short of the boundary and an orphan root commit pass when they are clean", async () => {
  const { deps, bare } = setup();
  const clone = shallowClone(bare);
  commitFile(clone, "s.txt", "s\n");
  const onTop = await checkPush({ ...deps, cwd: clone, root: clone, words: ["git", "push", "origin"] });
  assert.equal(onTop.decision, "allow");
  git(clone, "checkout", "-q", "--orphan", "fresh");
  git(clone, "rm", "-rf", "-q", ".");
  commitFile(clone, "o.txt", "orphan\n");
  const orphan = await checkPush({ ...deps, cwd: clone, root: clone, words: ["git", "push", "origin", "fresh"] });
  assert.equal(orphan.decision, "allow");
  assert.ok(existsSync(join(clone, ".git", "shallow")));
});

test("C85: in a blob-filtered clone git cannot read the commits of a push to a bare URL and fetches nothing", async () => {
  const { deps, bare, work } = setup();
  git(bare, "config", "uploadpack.allowFilter", "true");
  git(bare, "config", "uploadpack.allowAnySHA1InWant", "true");
  const clone = join(work, "..", `filtered-${Date.now()}`);
  git(work, "clone", "-q", "--no-checkout", "--filter=blob:none", `file://${bare}`, clone);
  const before = git(clone, "count-objects", "-v");
  const denied = await checkPush({ ...deps, cwd: clone, root: clone, words: ["git", "push", `file://${bare}`] });
  assert.equal(denied.decision, "deny");
  assert.match(denied.reason, REFUSED);
  assert.equal(git(clone, "count-objects", "-v"), before);
});
