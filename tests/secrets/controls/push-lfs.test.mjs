import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checkPush, scanById } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, git, scanArgs, setup, texts } from "./push-world.mjs";

const CAP = 10 * 1024 * 1024;
const oidOf = (content) => createHash("sha256").update(content).digest("hex");
const pointerOf = (oid, size, version = "https://git-lfs.github.com/spec/v1") => `version ${version}\noid sha256:${oid}\nsize ${size}\n`;
const storeAt = (dir, oid) => join(dir, "objects", oid.slice(0, 2), oid.slice(2, 4), oid);

function putObject(dir, content, oid = oidOf(content)) {
  const path = storeAt(dir, oid);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return oid;
}

function pointerCommit(world, content, { name = "prod.env", store = true } = {}) {
  const oid = oidOf(content);
  if (store) putObject(join(world.work, ".git", "lfs"), content, oid);
  commitFile(world.work, name, pointerOf(oid, content.length));
  return oid;
}

test("R2-SE-5: a pushed LFS pointer is scanned through its local object and a secret in it is denied", async () => {
  const world = setup();
  pointerCommit(world, `token ${SEED}\n`);
  const result = await checkPush(world.deps);
  assert.equal(result.decision, "deny");
  assert.match(result.reason, /prod\.env|\(\d+ characters\), line 1/);
  assert.ok(!result.reason.includes(SEED));
});

test("R2-SE-5: a clean local object lets the pointer push", async () => {
  const world = setup();
  pointerCommit(world, "just some model weights\n");
  assert.equal((await checkPush(world.deps)).decision, "allow");
});

test("R2-SE-5: a pointer whose local object is missing is denied as unreadable", async () => {
  const world = setup();
  pointerCommit(world, `token ${SEED}\n`, { store: false });
  const result = await checkPush(world.deps);
  assert.equal(result.decision, "deny");
  assert.ok(result.reason.startsWith(texts.pushUnreadable.split("{id}")[0]));
});

test("R2-SE-5: a pointer whose local object is over 10 MB is denied as too large", async () => {
  const world = setup();
  const big = "a line of filler text\n".repeat(Math.ceil((CAP + 1024) / 22));
  pointerCommit(world, big);
  const result = await checkPush(world.deps);
  assert.equal(result.decision, "deny");
  assert.ok(result.reason.startsWith(texts.pushTooLarge.split("{id}")[0]));
});

test("R2-SE-5: lfs.storage moves the store and a relative value is read from the git folder", async () => {
  const world = setup();
  const content = `token ${SEED}\n`;
  const oid = oidOf(content);
  putObject(join(world.work, ".git", "custom-store"), content, oid);
  commitFile(world.work, "prod.env", pointerOf(oid, content.length));
  assert.equal((await checkPush(world.deps)).reason.startsWith(texts.pushUnreadable.split("{id}")[0]), true);
  git(world.work, "config", "lfs.storage", "custom-store");
  const relative = await checkPush(world.deps);
  assert.equal(relative.decision, "deny");
  assert.match(relative.reason, /\(\d+ characters\)/);
  git(world.work, "config", "lfs.storage", join(world.work, ".git", "custom-store"));
  assert.match((await checkPush(world.deps)).reason, /\(\d+ characters\)/);
});

test("R2-SE-5: a pointer that only changes its oid is still resolved, and an older pointer version is too", async () => {
  const world = setup();
  const first = "first object\n";
  const second = `token ${SEED}\n`;
  putObject(join(world.work, ".git", "lfs"), first);
  commitFile(world.work, "prod.env", pointerOf(oidOf(first), first.length));
  git(world.work, "push", "-q", "origin", "main");
  putObject(join(world.work, ".git", "lfs"), second);
  commitFile(world.work, "prod.env", pointerOf(oidOf(second), first.length, "https://hawser.github.com/spec/v1"));
  assert.match((await checkPush(world.deps)).reason, /\(\d+ characters\)/);
});

test("R2-SE-5: the pointer works from a linked worktree because the store is in the common git folder", async () => {
  const world = setup();
  const content = `token ${SEED}\n`;
  const oid = putObject(join(world.work, ".git", "lfs"), content);
  const linked = `${world.work}-linked`;
  git(world.work, "worktree", "add", "-q", "-b", "feat/x", linked);
  commitFile(linked, "prod.env", pointerOf(oid, content.length));
  const result = await checkPush({ ...world.deps, cwd: linked, root: linked, words: ["git", "push", "origin", "feat/x"] });
  assert.match(result.reason, /\(\d+ characters\)/);
});

test("R2-SE-5: text that only looks like a pointer, or an oid line in prose, needs no object", async () => {
  const world = setup();
  commitFile(world.work, "notes.md", `The pointer has a line:\noid sha256:${"a".repeat(64)}\nand nothing else.\n`);
  commitFile(world.work, "fake.txt", `oid sha256:${"b".repeat(64)}\nsize 5\n`);
  assert.equal((await checkPush(world.deps)).decision, "allow");
});

test("R2-SE-5: the scan by id also reads the local object", async () => {
  const world = setup();
  const content = `token ${SEED}\n`;
  const oid = putObject(join(world.work, ".git", "lfs"), content);
  commitFile(world.work, "prod.env", pointerOf(oid, content.length));
  const denied = await checkPush({ ...world.deps, words: ["git", "push", "origin", "main"] });
  assert.equal(denied.decision, "deny");
  const missing = oidOf("another");
  commitFile(world.work, "other.env", pointerOf(missing, 7));
  const unreadable = await checkPush(world.deps);
  const result = await scanById(scanArgs(world, unreadable.id));
  assert.equal(result.exit, 1);
  assert.deepEqual(result.lines, [texts.scanUnreadable]);
});
