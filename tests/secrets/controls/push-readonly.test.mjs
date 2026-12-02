import assert from "node:assert/strict";
import { chmodSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { PART_CAP_BYTES, checkPush, scanById } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readPushRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, scanArgs, setup, texts } from "./push-world.mjs";

const everyName = (folder) => readdirSync(folder, { recursive: true }).map(String);
const readOnly = (home) => chmodSync(home, 0o500);
const writable = (home) => chmodSync(home, 0o700);
const bigLine = `${"x".repeat(98)}\n`;
const overCap = () => bigLine.repeat(Math.ceil((PART_CAP_BYTES + 1024) / (bigLine.length + 1)));

test("C76: a secret push stays denied in a read-only state folder, names calmer doctor, offers no allow id and leaves no half file", async () => {
  const world = setup();
  commitFile(world.work, "s.txt", `token ${SEED}\n`);
  const before = everyName(world.home);
  readOnly(world.home);
  try {
    const denied = await checkPush(world.deps);
    assert.equal(denied.decision, "deny");
    assert.equal(denied.id, null);
    assert.ok(denied.reason.endsWith(texts.blockNotSaved));
    assert.ok(denied.reason.includes("calmer doctor"));
    assert.ok(!denied.reason.includes("calmer secrets allow"));
  } finally {
    writable(world.home);
  }
  assert.deepEqual(everyName(world.home), before);
});

test("C76: a refused large push in a read-only state folder is denied with the sentence that names calmer doctor", async () => {
  const world = setup();
  commitFile(world.work, "big.txt", overCap());
  const before = everyName(world.home);
  readOnly(world.home);
  try {
    const denied = await checkPush(world.deps);
    assert.equal(denied.decision, "deny");
    assert.equal(denied.reason, texts.blockNotSaved);
    assert.equal(denied.id, null);
  } finally {
    writable(world.home);
  }
  assert.deepEqual(everyName(world.home), before);
});

test("C76: a refused large push with no secrets.key makes the key and carries the id of its record", async () => {
  const world = setup();
  commitFile(world.work, "big.txt", overCap());
  assert.equal(existsSync(join(world.home, "secrets.key")), false);
  const denied = await checkPush(world.deps);
  assert.match(denied.id ?? "", /^[0-9a-f]{16}$/);
  assert.match(denied.reason, new RegExp(`calmer secrets scan ${denied.id}`));
  const key = loadKey(world.home);
  assert.equal(key.length, 32);
  assert.equal(readPushRecord({ home: world.home, atomic: world.atomic, key, id: denied.id }).status, "ok");
});

test("C76: the scan by id in a read-only state folder still prints its findings", async () => {
  const world = setup();
  commitFile(world.work, "big.txt", `${overCap()}token ${SEED}\n`);
  const denied = await checkPush(world.deps);
  readOnly(world.home);
  try {
    const found = await scanById(scanArgs(world, denied.id));
    assert.equal(found.exit, 1);
    assert.match(found.lines[0], /big\.txt:\d+ /);
    assert.ok(!found.lines.join("\n").includes(SEED));
  } finally {
    writable(world.home);
  }
});

test("C76: the scan by id of a clean range that cannot save its result says so, names calmer doctor and clears nothing", async () => {
  const world = setup();
  commitFile(world.work, "big.txt", overCap());
  const denied = await checkPush(world.deps);
  const folder = join(world.home, "state", "scan", "push");
  readOnly(folder);
  try {
    const result = await scanById(scanArgs(world, denied.id));
    assert.deepEqual([result.exit, result.lines], [1, [texts.scanNotSaved]]);
    assert.ok(result.lines[0].includes("calmer doctor"));
  } finally {
    writable(folder);
  }
  assert.equal(readPushRecord({ home: world.home, atomic: world.atomic, key: loadKey(world.home), id: denied.id }).record.cleared, false);
});
