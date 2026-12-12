import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { git as sh, makeEnv } from "../worktrees/lib/env.mjs";
import { moveBoth } from "./lib/move.mjs";
import { REPO_STAMP, layerDoc, read, repoFile, write } from "./lib/world.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const KIND = "change-host-fingerprint";
const ROOT_COMMIT = "0123456789abcdef0123456789abcdef01234567";
const WATCHED = { mergeMethods: ["merge", "squash"], deleteBranchOnMerge: false, autoMerge: true, requiredChecks: ["build", "lint"], issueTypes: ["Bug", "Task"], lockedLabels: [] };
const record = (fingerprint) => ({ v: 2, rootCommit: ROOT_COMMIT, nodeId: "R_kgDOAbCdEf", fingerprint, watched: WATCHED, readAt: "2026-05-01T10:00:00.000Z" });
const OLD_RECORD = record("a".repeat(64));
const oldFile = (env) => join(env.home, "repos", OLD, "fingerprint.json");
const newFile = (env) => join(env.home, "repos", NEW, "fingerprint.json");
const text = (result) => result.lines.join("\n");

function configured(t) {
  const env = makeEnv(t);
  write(repoFile(env.home), layerDoc(REPO_STAMP, { "size.mode": "off" }, { active: true }));
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

const move = (env) => moveBoth({ home: env.home, cwd: env.repo, exec: env.exec, atomic: env.atomic, mask: env.masker.mask, masker: env.masker }, OLD, NEW);

test("config move carries the stored fingerprint with the layer, byte for byte, keys of other changes included", async (t) => {
  const env = configured(t);
  await env.atomic.writeKind(KIND, oldFile(env), OLD_RECORD);
  const before = readFileSync(oldFile(env));
  const result = await move(env);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(existsSync(newFile(env)), true);
  assert.equal(readFileSync(newFile(env)).equals(before), true);
  assert.equal(read(newFile(env)).rootCommit, ROOT_COMMIT);
  assert.equal(existsSync(oldFile(env)), false);
  assert.equal(existsSync(repoFile(env.home)), false);
  assert.deepEqual(read(join(env.home, "repos", NEW, "config.json")), layerDoc(`repo:${NEW}`, { "size.mode": "off" }, { active: true }));
  assert.match(text(result), /moved the stored fingerprint of the rules/);
});

test("config move without a stored fingerprint creates none at the new name and says nothing about it", async (t) => {
  const env = configured(t);
  const result = await move(env);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(existsSync(newFile(env)), false);
  assert.doesNotMatch(text(result), /fingerprint/);
});

test("config move keeps the fingerprint that the new name already has and leaves the old one where it is", async (t) => {
  const env = configured(t);
  await env.atomic.writeKind(KIND, oldFile(env), OLD_RECORD);
  await env.atomic.writeKind(KIND, newFile(env), record("b".repeat(64)));
  const keptOld = readFileSync(oldFile(env));
  const keptNew = readFileSync(newFile(env));
  const result = await move(env);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(readFileSync(newFile(env)).equals(keptNew), true);
  assert.equal(readFileSync(oldFile(env)).equals(keptOld), true);
  assert.doesNotMatch(text(result), /moved the stored fingerprint/);
});

test("config move does not carry a damaged fingerprint file and still moves the layer", async (t) => {
  const env = configured(t);
  mkdirSync(dirname(oldFile(env)), { recursive: true });
  writeFileSync(oldFile(env), "{ this is not json");
  const result = await move(env);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(existsSync(newFile(env)), false);
  assert.equal(existsSync(join(env.home, "repos", NEW, "config.json")), true);
  assert.equal(readdirSync(join(env.home, "repos", NEW)).some((name) => name.startsWith("fingerprint")), false);
});
