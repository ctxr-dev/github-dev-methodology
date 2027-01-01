import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { git as sh, makeEnv } from "../worktrees/lib/env.mjs";
import { applyMove, moveBoth, planMove } from "./lib/move.mjs";
import { REPO_STAMP, layerDoc, repoFile, write } from "./lib/world.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const WATCHED = { mergeMethods: ["merge"], deleteBranchOnMerge: false, autoMerge: true, requiredChecks: [], issueTypes: [], lockedLabels: [] };
const RECORD = { v: 2, rootCommit: "0123456789abcdef0123456789abcdef01234567", nodeId: "R_kgDOAbCdEf", fingerprint: "a".repeat(64), watched: WATCHED, readAt: "2026-05-01T10:00:00.000Z" };
const NEWER = `${JSON.stringify({ v: 3, rootCommit: RECORD.rootCommit })}\n`;
const oldFile = (env) => join(env.home, "repos", OLD, "fingerprint.json");
const newFile = (env) => join(env.home, "repos", NEW, "fingerprint.json");
const newLayer = (env) => join(env.home, "repos", NEW, "config.json");
const text = (result) => result.lines.join("\n");
const contextOf = (env) => ({ home: env.home, cwd: env.repo, exec: env.exec, atomic: env.atomic, mask: env.masker.mask, masker: env.masker });

function put(file, raw) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, raw);
}

function configured(t, raw) {
  const env = makeEnv(t);
  write(repoFile(env.home), layerDoc(REPO_STAMP, { "size.mode": "off" }, { active: true }));
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  if (raw !== undefined) put(oldFile(env), raw);
  return env;
}

for (const raw of ["[1,2,3]\n", "\"x\"\n", "{}\n", "{\"v\":1}\n", "null\n"]) {
  test(`config move does not carry a fingerprint file that is valid JSON but not a record (${raw.trim()}), exits 0 and leaves the file where it is`, async (t) => {
    const env = configured(t, raw);
    const result = await moveBoth(contextOf(env), OLD, NEW);
    assert.equal(result.exit, EXIT.ok, text(result));
    assert.equal(existsSync(newLayer(env)), true);
    assert.equal(existsSync(repoFile(env.home)), false);
    assert.equal(existsSync(newFile(env)), false);
    assert.equal(readFileSync(oldFile(env), "utf8"), raw);
  });
}

test("config move stops before anything moves when the fingerprint file of the old name is of a newer version, and keeps its bytes", async (t) => {
  const env = configured(t, NEWER);
  const id = await planMove(contextOf(env), OLD, NEW);
  const result = await applyMove(contextOf(env), OLD, NEW, id);
  assert.equal(result.exit, EXIT.incompatible, text(result));
  assert.equal(existsSync(repoFile(env.home)), true);
  assert.equal(existsSync(newLayer(env)), false);
  assert.equal(readFileSync(oldFile(env), "utf8"), NEWER);
});

test("config move stops before anything moves when the fingerprint file of the new name is of a newer version, and keeps both files", async (t) => {
  const env = configured(t, `${JSON.stringify(RECORD)}\n`);
  put(newFile(env), NEWER);
  const id = await planMove(contextOf(env), OLD, NEW);
  const result = await applyMove(contextOf(env), OLD, NEW, id);
  assert.equal(result.exit, EXIT.incompatible, text(result));
  assert.equal(existsSync(repoFile(env.home)), true);
  assert.equal(existsSync(newLayer(env)), false);
  assert.equal(readFileSync(newFile(env), "utf8"), NEWER);
  assert.equal(existsSync(oldFile(env)), true);
});

test("config move carries the bytes of the fingerprint file as they are, with its own key order, spacing and ending", async (t) => {
  const raw = JSON.stringify({ watched: RECORD.watched, fingerprint: RECORD.fingerprint, extra: { keep: [1, 2] }, nodeId: RECORD.nodeId, v: 2 });
  const env = configured(t, raw);
  const result = await moveBoth(contextOf(env), OLD, NEW);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(readFileSync(newFile(env), "utf8"), raw);
  assert.equal(existsSync(oldFile(env)), false);
  assert.match(text(result), /moved the stored fingerprint of the rules/);
});
