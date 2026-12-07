import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { makeEnv } from "../worktrees/lib/env.mjs";
import { moveBoth } from "./lib/move.mjs";
import { layerDoc, read, write } from "./lib/world.mjs";

const OLD = "local/0123456789abcdef";
const NEW = "local/fedcba9876543210";
const HOSTED = "github.com/acme/widgets";
const KIND = "change-host-fingerprint";
const RECORD = { v: 2, rootCommit: "0123456789abcdef0123456789abcdef01234567" };
const SETTINGS = { "size.mode": "off" };
const folder = (env, name) => join(env.home, "repos", name);
const text = (result) => result.lines.join("\n");
const contextOf = (env) => ({ home: env.home, cwd: env.repo, exec: env.exec, atomic: env.atomic, mask: env.masker.mask, masker: env.masker });

function withOldLayer(t) {
  const env = makeEnv(t);
  write(join(folder(env, OLD), "config.json"), layerDoc(`repo:${OLD}`, SETTINGS, { active: true }));
  return env;
}

test("config move takes two names of repositories with no origin and moves the layer with its stored first commit", async (t) => {
  const env = withOldLayer(t);
  await env.atomic.writeKind(KIND, join(folder(env, OLD), "fingerprint.json"), RECORD);
  const result = await moveBoth(contextOf(env), OLD, NEW);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.match(text(result), new RegExp(`moved the layer of ${OLD} to ${NEW}`));
  assert.deepEqual(read(join(folder(env, NEW), "config.json")), layerDoc(`repo:${NEW}`, SETTINGS, { active: true }));
  assert.deepEqual(read(join(folder(env, NEW), "fingerprint.json")), RECORD);
  assert.equal(existsSync(join(folder(env, OLD), "config.json")), false);
  assert.equal(existsSync(join(folder(env, OLD), "fingerprint.json")), false);
});

test("config move takes a name with no origin on one side and a hosted name on the other", async (t) => {
  const env = withOldLayer(t);
  const result = await moveBoth(contextOf(env), OLD, HOSTED);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.deepEqual(read(join(folder(env, HOSTED), "config.json")), layerDoc(`repo:${HOSTED}`, SETTINGS, { active: true }));
  assert.equal(existsSync(join(folder(env, OLD), "config.json")), false);
});

test("config move refuses a name with no origin whose id is not 16 lowercase hex digits, or that holds a path, and writes nothing", async (t) => {
  const env = withOldLayer(t);
  for (const bad of ["local/xyz", "local/0123456789ABCDEF", "local/0123456789abcdef0", "local/0123456789abcdef/extra", "local", "local/", "local/.."]) {
    const result = await run(["move", OLD, bad], contextOf(env));
    assert.notEqual(result.exit, EXIT.ok, bad);
    assert.match(text(result), /give each repository as host\/owner\/repo/, bad);
  }
  assert.equal(existsSync(join(env.home, "previews")), false);
  assert.equal(existsSync(join(folder(env, OLD), "config.json")), true);
});
