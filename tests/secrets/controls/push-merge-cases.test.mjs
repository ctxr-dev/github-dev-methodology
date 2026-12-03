import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ensureKey, loadKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { checkPush, createReader, scanById } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readPushRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, git, scanArgs, setup, texts } from "./push-world.mjs";

function mergeWorld({ left, right, resolution, base = [] }) {
  const world = setup();
  const { work } = world;
  for (const [name, content] of base) commitFile(work, name, content);
  git(work, "push", "-q", "origin", "main");
  git(work, "checkout", "-q", "-b", "side");
  right(work);
  git(work, "checkout", "-q", "main");
  left(work);
  try {
    git(work, "merge", "-q", "--no-ff", "--no-commit", "side");
  } catch {
    git(work, "status", "--short");
  }
  resolution(work);
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "merge side");
  return world;
}

const setFile = (name, content) => (work) => {
  writeFileSync(join(work, name), content);
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", `edit ${name}`);
};

const conflictOn = (name, mine, theirs) => ({ left: setFile(name, mine), right: setFile(name, theirs), base: [[name, "base\n"]] });
const idOf = (reason) => /scan ([0-9a-f]{16})/.exec(reason)?.[1];

test("C81: a token that a merge adds only in its resolution of a text file is found in the combined diff", async () => {
  const world = mergeWorld({ ...conflictOn("r.txt", "mine\n", "theirs\n"), resolution: (work) => writeFileSync(join(work, "r.txt"), `resolved ${SEED}\n`) });
  const result = await checkPush(world.deps);
  assert.equal(result.decision, "deny");
  assert.match(result.reason, /\(\d+ characters\), line 1/);
});

for (const [name, mine, theirs] of [
  ["a NUL file", Buffer.from("a\0mine\n"), Buffer.from("a\0theirs\n")],
  ["a -diff file", "mine\n", "theirs\n"],
]) {
  test(`C81: a token that only the resolution of ${name} holds is denied as binary with an uncleared record, and the scan by id finds it`, async () => {
    const world = mergeWorld({
      left: (work) => {
        if (name === "a -diff file") commitFile(work, ".gitattributes", "*.dat -diff\n");
        setFile("r.dat", mine)(work);
      },
      right: setFile("r.dat", theirs),
      base: [["r.dat", Buffer.from("a\0base\n")]],
      resolution: (work) => writeFileSync(join(work, "r.dat"), Buffer.concat([Buffer.from("a\0"), Buffer.from(`${SEED}\n`)])),
    });
    const result = await checkPush(world.deps);
    assert.equal(result.decision, "deny");
    assert.equal(result.reason, texts.pushBinaryMerge.replace("{id}", result.id));
    const record = readPushRecord({ home: world.home, atomic: world.atomic, key: loadKey(world.home), id: result.id });
    assert.equal(record.record.cleared, false);
    const found = await scanById(scanArgs(world, result.id));
    assert.equal(found.exit, 1);
    assert.match(found.lines[0], /r\.dat:1 /);
    assert.ok(!found.lines.join("\n").includes(SEED));
  });
}

test("C81: a binary merge whose resolution is clean is cleared by the scan by id and the push then passes", async () => {
  const world = mergeWorld({
    left: setFile("r.dat", Buffer.from("a\0mine\n")),
    right: setFile("r.dat", Buffer.from("a\0theirs\n")),
    base: [["r.dat", Buffer.from("a\0base\n")]],
    resolution: (work) => writeFileSync(join(work, "r.dat"), Buffer.from("a\0clean\n")),
  });
  const denied = await checkPush(world.deps);
  assert.equal(denied.reason, texts.pushBinaryMerge.replace("{id}", denied.id));
  const done = await scanById(scanArgs(world, denied.id));
  assert.equal(done.exit, 0);
  assert.equal((await checkPush(world.deps)).decision, "allow");
});

test("C81: a merge whose only parts are a mode change, a deleted file or an empty file holds no binary line and passes", async () => {
  const world = mergeWorld({
    base: [["run.sh", "echo\n"], ["gone.txt", "bye\n"], ["e.txt", "x\n"]],
    left: (work) => {
      chmodSync(join(work, "run.sh"), 0o755);
      git(work, "rm", "-q", "gone.txt");
      writeFileSync(join(work, "e.txt"), "");
      git(work, "add", "-A");
      git(work, "commit", "-q", "-m", "left");
    },
    right: setFile("other.txt", "other\n"),
    resolution: () => undefined,
  });
  assert.equal((await checkPush(world.deps)).decision, "allow");
});

test("C81: a merge of a branch that the remote already has passes although that branch holds an old hit", async () => {
  const world = setup();
  const { work, deps } = world;
  await ensureKey(world);
  git(work, "checkout", "-q", "-b", "old");
  commitFile(work, "old.txt", `old ${SEED}\n`);
  git(work, "push", "-q", "origin", "old");
  git(work, "checkout", "-q", "main");
  commitFile(work, "m.txt", "m\n");
  assert.equal((await checkPush(deps)).decision, "allow");
  git(work, "push", "-q", "origin", "main");
  commitFile(work, "n.txt", "n\n");
  git(work, "merge", "-q", "--no-ff", "-m", "merge old", "old");
  assert.equal((await checkPush(deps)).decision, "allow");
});

test("C81: the reader takes the columns of a three-parent and a four-parent merge from the hunk header", () => {
  const parts = [];
  const reader = createReader((part) => parts.push(part));
  reader.feed("diff --cc a.txt\n--- a/a.txt\n+++ b/a.txt\n@@@@ -1,3 -1,3 -1,3 +1,4 @@@@\n   keep\n++ two of three\n+++all three\n+++ghp_start\n+++ +leading plus\n+++  two spaces\n");
  reader.feed("diff --cc b.txt\n--- a/b.txt\n+++ b/b.txt\n@@@@@ -1,3 -1,3 -1,3 -1,3 +1,4 @@@@@\n+++ three of four\n++++all four\n++++ +leading plus\n");
  reader.end();
  assert.deepEqual(parts[0].added.map((item) => item.text), ["all three", "ghp_start", " +leading plus", "  two spaces"]);
  assert.deepEqual(parts[1].added.map((item) => item.text), ["all four", " +leading plus"]);
  assert.ok(!parts.some((part) => part.added.some((item) => item.text.includes("b/a.txt"))));
});

test("C81: a header line +++ b/path is not content, a first hunk that only deletes is read, and a line of one parent is not read", () => {
  const parts = [];
  const reader = createReader((part) => parts.push(part));
  reader.feed("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,0 @@\n-gone\n-gone2\n@@ -5,0 +4,2 @@\n+first\n+second\n");
  reader.feed("diff --cc y\n--- a/y\n+++ b/y\n@@@ -1,2 -1,2 +1,2 @@@\n+ one parent only\n -other parent\n++both\n");
  reader.end();
  assert.deepEqual(parts[0].added.map((item) => [item.line, item.text]), [[4, "first"], [5, "second"]]);
  assert.deepEqual(parts[1].added.map((item) => item.text), ["both"]);
});

test("C81: a line that ends in CR is read as ending in LF and a binary part is marked", () => {
  const parts = [];
  const reader = createReader((part) => parts.push(part));
  reader.feed("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -0,0 +1,1 @@\n+text\r\ndiff --git a/b.bin b/b.bin\nBinary files a/b.bin and b/b.bin differ\n");
  reader.end();
  assert.equal(parts[0].added[0].text, "text");
  assert.equal(parts[1].binary, true);
  const combined = [];
  const again = createReader((part) => combined.push(part));
  again.feed("diff --combined c.dat\nindex 6a76627,1c58c31..3d24dba\nBinary files differ\n");
  again.end();
  assert.deepEqual([combined[0].combined, combined[0].binary], [true, true]);
});
