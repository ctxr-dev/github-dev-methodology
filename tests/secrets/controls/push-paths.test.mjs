import assert from "node:assert/strict";
import { rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PART_CAP_BYTES, checkPush, scanById } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { pointerCommit, pointerOf, putObject, oidOf } from "./lfs-world.mjs";
import { commitFile, git, scanArgs, setup, texts } from "./push-world.mjs";

const SECRET_OBJECT = `token ${SEED}\n`;
const CLEAN_OBJECT = "a clean binary payload\n";
const FOUND = /\(\d+ characters\)/;
const UNREADABLE = texts.pushUnreadable.split("{id}")[0];
const TOO_LARGE = texts.pushTooLarge.split("{id}")[0];
const ZERO = "0".repeat(40);
const storeOf = (world) => join(world.work, ".git", "lfs");

function publish(world) {
  git(world.work, "push", "-q", "origin", "HEAD");
  git(world.work, "fetch", "-q", "origin");
}

function rewritingNames(exec, rewrite) {
  return {
    ...exec,
    execStream: async (command, args, options) => {
      if (!(args.includes("diff-tree") && args.includes("-z"))) return exec.execStream(command, args, options);
      const chunks = [];
      const result = await exec.execStream(command, args, { ...options, onChunk: (chunk, stream) => (stream === "stdout" ? chunks.push(chunk) : undefined) });
      options.onChunk(Buffer.from(rewrite(Buffer.concat(chunks).toString("utf8"))), "stdout");
      return result;
    },
  };
}

function binaryMerge(world, path, resolution) {
  const { work } = world;
  commitFile(work, path, Buffer.from("a\0base\n"));
  publish(world);
  git(work, "checkout", "-q", "-b", "side");
  commitFile(work, path, Buffer.from("a\0theirs\n"));
  git(work, "checkout", "-q", "main");
  commitFile(work, path, Buffer.from("a\0mine\n"));
  try {
    git(work, "merge", "-q", "--no-ff", "--no-commit", "side");
  } catch {
    git(work, "status", "--short");
  }
  writeFileSync(join(work, path), resolution);
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "merge side");
}

const BROKEN_LISTS = {
  "an entry too many": (text) => `${text}:000000 100644 ${ZERO} ${oidOf("x").slice(0, 40)} A\0extra.txt\0`,
  "an entry too few": () => "",
  "an entry cut short": (text) => `${text}:000000 100644 ${ZERO} ${ZERO} A\0`,
  "an entry that says nothing about its status": (text) => `${text}:000000 100644 ${ZERO} ${ZERO}\0extra.txt\0`,
  "text after the last separator": (text) => `${text}tail`,
  "a status that is not a change": (text) => text.replace(" A\0", " Z\0"),
  "a mode that is not a mode": (text) => text.replace(":000000 ", ":00000 "),
  "an object id that is not one": (text) => text.replace(/ [0-9a-f]{40} A\0/, ` ${"z".repeat(40)} A\0`),
  "an entry without its colon": (text) => text.replace(":000000", "000000"),
  "an entry without a path": (text) => text.replace("model.bin", ""),
  "a file that the list shows deleted and the patch shows added": (text) => text.replace(/ [0-9a-f]{40} A\0/, ` ${ZERO} D\0`),
};

for (const [path, tail] of [["dir b/model.bin", "model.bin"], ["a b/c b/model.bin", "model.bin"], ["dir b/sub/model.bin", "sub/model.bin"]]) {
  test(`R3-SE-3: the pointer ${JSON.stringify(path)} is read by its own path and not by the text after its last " b/"`, async () => {
    const world = setup();
    commitFile(world.work, tail, "an ordinary small file\n");
    publish(world);
    pointerCommit(world, SECRET_OBJECT, { name: path });
    const result = await checkPush(world.deps);
    assert.equal(result.decision, "deny");
    assert.match(result.reason, FOUND);
    assert.ok(!result.reason.includes(SEED));
  });
}

for (const quotePath of ["true", "false"]) {
  test(`R3-SE-4: a clean pointer at a non-ASCII path is allowed with core.quotePath=${quotePath}`, async () => {
    const world = setup();
    git(world.work, "config", "core.quotePath", quotePath);
    pointerCommit(world, CLEAN_OBJECT, { name: "assets/mod\u00e8le.bin" });
    const result = await checkPush(world.deps);
    assert.equal(result.decision, "allow", String(result.reason));
  });
}

for (const name of ["tab\there.bin", "new\nline.bin", 'quote"d.bin', "back\\slash.bin", "sp ace/b/ x.bin", "uni\u00e8/\u4e2d\u6587.bin"]) {
  test(`R3-SE-4: the pointer ${JSON.stringify(name)} is found by its real path and its object is scanned`, async () => {
    const world = setup();
    pointerCommit(world, SECRET_OBJECT, { name });
    const result = await checkPush(world.deps);
    assert.equal(result.decision, "deny");
    assert.match(result.reason, FOUND);
    const clean = setup();
    pointerCommit(clean, CLEAN_OBJECT, { name });
    assert.equal((await checkPush(clean.deps)).decision, "allow");
  });
}

test("R3-SE-4: the refusal of a missing object at a non-ASCII path and the scan it names agree, and the scan clears the push once the object is there", async () => {
  const world = setup();
  const oid = pointerCommit(world, CLEAN_OBJECT, { name: "assets/mod\u00e8le.bin", store: false });
  const refused = await checkPush(world.deps);
  assert.equal(refused.decision, "deny");
  assert.ok(refused.reason.startsWith(UNREADABLE));
  const waiting = await scanById(scanArgs(world, refused.id));
  assert.deepEqual([waiting.exit, waiting.lines], [1, [texts.scanUnreadable]]);
  putObject(storeOf(world), CLEAN_OBJECT, oid);
  const cleared = await scanById(scanArgs(world, refused.id));
  assert.equal(cleared.exit, 0);
  assert.equal((await checkPush(world.deps)).decision, "allow");
});

test("R3-SE-4: a path with control characters is shown escaped, never as it is, in the lines of the scan", async () => {
  const world = setup();
  const name = "esc\u001b[31m\nred.bin";
  pointerCommit(world, SECRET_OBJECT, { name, store: false });
  const refused = await checkPush(world.deps);
  assert.ok(refused.reason.startsWith(UNREADABLE));
  putObject(storeOf(world), SECRET_OBJECT);
  const scanned = await scanById(scanArgs(world, refused.id));
  assert.equal(scanned.exit, 1);
  assert.ok(scanned.lines.length > 0);
  for (const line of scanned.lines) assert.doesNotMatch(line, /[\u0000-\u001f\u007f]/);
  assert.ok(scanned.lines[0].includes("esc\\u{1b}[31m\\u{a}red.bin (lfs object):1"), scanned.lines[0]);
});

test("a pointer that replaces a symlink at the same path is read as the new file", async () => {
  const world = setup();
  symlinkSync("README.md", join(world.work, "model.bin"));
  git(world.work, "add", "-A");
  git(world.work, "commit", "-q", "-m", "link");
  publish(world);
  rmSync(join(world.work, "model.bin"));
  pointerCommit(world, SECRET_OBJECT, { name: "model.bin" });
  const result = await checkPush(world.deps);
  assert.equal(result.decision, "deny");
  assert.match(result.reason, FOUND);
});

test("a merge that changes a pointer at a path with a space and a non-ASCII letter is read by the path of the merge", async () => {
  const world = setup();
  const { work } = world;
  const path = "dir b/modèle.bin";
  pointerCommit(world, CLEAN_OBJECT, { name: path });
  publish(world);
  assert.equal((await checkPush(world.deps)).decision, "allow");
  git(work, "checkout", "-q", "-b", "side");
  commitFile(work, "side.txt", "side\n");
  git(work, "checkout", "-q", "main");
  commitFile(work, "main.txt", "main\n");
  git(work, "merge", "-q", "--no-ff", "--no-commit", "side");
  const oid = putObject(storeOf(world), SECRET_OBJECT);
  writeFileSync(join(work, path), pointerOf(oid, SECRET_OBJECT.length));
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "merge side");
  const result = await checkPush(world.deps);
  assert.equal(result.decision, "deny");
  assert.match(result.reason, FOUND);
});

test("the names of the files are the ones git lists with NUL separators: a list that does not fit the patch is a push that cannot be read", async () => {
  const world = setup();
  pointerCommit(world, CLEAN_OBJECT, { name: "model.bin" });
  for (const [what, rewrite] of Object.entries(BROKEN_LISTS)) {
    const result = await checkPush({ ...world.deps, exec: rewritingNames(world.exec, rewrite) });
    assert.equal(result.decision, "deny", what);
    assert.ok(result.reason.startsWith(UNREADABLE), `${what}: ${result.reason}`);
  }
  assert.equal((await checkPush({ ...world.deps, exec: rewritingNames(world.exec, (text) => text) })).decision, "allow");
  assert.equal((await checkPush(world.deps)).decision, "allow");
});

test("a list of files longer than the cap is too large to check here and not a push that cannot be read", async () => {
  const world = setup();
  pointerCommit(world, CLEAN_OBJECT, { name: "model.bin" });
  const result = await checkPush({ ...world.deps, exec: rewritingNames(world.exec, () => "x".repeat(PART_CAP_BYTES + 1)) });
  assert.equal(result.decision, "deny");
  assert.ok(result.reason.startsWith(TOO_LARGE), result.reason);
});

test("a binary merge at a path with a space is read again by scan by id under its own path", async () => {
  const world = setup();
  binaryMerge(world, "dir b/r.dat", Buffer.concat([Buffer.from("a\0"), Buffer.from(`${SEED}\n`)]));
  const denied = await checkPush(world.deps);
  assert.equal(denied.reason, texts.pushBinaryMerge.replace("{id}", denied.id));
  const found = await scanById(scanArgs(world, denied.id));
  assert.equal(found.exit, 1);
  assert.match(found.lines[0], /dir b\/r\.dat:1 /);
  assert.ok(!found.lines.join("\n").includes(SEED));
});

test("a merge that cannot be read against one of its parents is not read in part", async () => {
  const world = setup();
  binaryMerge(world, "dir b/r.dat", Buffer.concat([Buffer.from("a\0"), Buffer.from(`${SEED}\n`)]));
  const denied = await checkPush(world.deps);
  const second = git(world.work, "rev-parse", "HEAD^2");
  const exec = { ...world.exec, execStream: async (command, args, options) => (args.includes("diff-tree") && args.at(-2) === second ? { status: 128, stopped: false } : world.exec.execStream(command, args, options)) };
  const read = await scanById(scanArgs(world, denied.id, { exec }));
  assert.deepEqual([read.exit, read.lines], [1, [texts.scanUnreadable]]);
});
