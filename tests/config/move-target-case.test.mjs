import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { makeEnv } from "../worktrees/lib/env.mjs";
import { moveBoth } from "./lib/move.mjs";
import { layerDoc, read, write } from "./lib/world.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const SETTINGS = { "size.mode": "off" };
const folder = (env, name) => join(env.home, "repos", name);
const text = (result) => result.lines.join("\n");
const contextOf = (env) => ({ home: env.home, cwd: env.repo, exec: env.exec, atomic: env.atomic, mask: env.masker.mask, masker: env.masker });

function withLayer(t, name) {
  const env = makeEnv(t);
  write(join(folder(env, name), "config.json"), layerDoc(`repo:${name}`, SETTINGS, { active: true }));
  return env;
}

test("config move writes the new layer under the lower-case name whatever the case that was typed", async (t) => {
  const env = withLayer(t, OLD);
  const result = await moveBoth(contextOf(env), OLD, "GitHub.com/Acme/Gadgets");
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(result.data.to, NEW);
  assert.deepEqual(read(join(folder(env, NEW), "config.json")), layerDoc(`repo:${NEW}`, SETTINGS, { active: true }));
  assert.equal(existsSync(join(folder(env, OLD), "config.json")), false);
});

test("config move reads the old name as typed, so a folder that an earlier build made with capitals can be moved", async (t) => {
  const mixed = "github.com/Acme/Widgets";
  const env = withLayer(t, mixed);
  const result = await moveBoth(contextOf(env), mixed, NEW);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.deepEqual(read(join(folder(env, NEW), "config.json")), layerDoc(`repo:${NEW}`, SETTINGS, { active: true }));
});
