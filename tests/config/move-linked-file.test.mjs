import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readlinkSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { dispatch } from "../worktrees/lib/dispatch.mjs";
import { git as sh, makeEnv } from "../worktrees/lib/env.mjs";
import { REPO_STAMP, layerDoc, repoFile, write } from "./lib/world.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const RECORD = `${JSON.stringify({ v: 2, nodeId: null, fingerprint: "a".repeat(64), watched: {} })}\n`;
const fileOf = (env, id, name) => join(env.home, "repos", id, name);
const treeOf = (env, id) => join(env.home, "worktrees", id, "feat-abc-1");

async function leased(t) {
  const env = makeEnv(t);
  write(repoFile(env.home), layerDoc(REPO_STAMP, { "size.mode": "off" }, { active: true }));
  assert.equal((await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1"])).code, 0);
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

function linkTo(link, target) {
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(target, link);
}

function movedAside(env, path) {
  const kept = join(env.base, "kept.json");
  renameSync(path, kept);
  linkTo(path, kept);
}

const LINKS = {
  "the fingerprint file of the old name is a symlink to a record": (env) => {
    const path = fileOf(env, OLD, "fingerprint.json");
    writeFileSync(path, RECORD);
    movedAside(env, path);
    return path;
  },
  "a dangling symlink is where the fingerprint file of the new name goes": (env) => {
    writeFileSync(fileOf(env, OLD, "fingerprint.json"), RECORD);
    const path = fileOf(env, NEW, "fingerprint.json");
    linkTo(path, join(env.base, "nowhere.json"));
    return path;
  },
  "the layer file of the old name is a symlink": (env) => {
    const path = fileOf(env, OLD, "config.json");
    movedAside(env, path);
    return path;
  },
  "a dangling symlink is where the layer file of the new name goes": (env) => {
    const path = fileOf(env, NEW, "config.json");
    linkTo(path, join(env.base, "nowhere.json"));
    return path;
  },
};

for (const [name, arrange] of Object.entries(LINKS)) {
  test(`config move stops before anything moves when ${name}`, async (t) => {
    const env = await leased(t);
    const link = arrange(env);
    const target = readlinkSync(link);
    const preview = await dispatch(env, ["config", "move", OLD, NEW]);
    const id = (preview.text.match(/--apply\s+([0-9a-f]{8,})/) ?? [])[1];
    assert.ok(id, preview.text);
    const refused = await dispatch(env, ["config", "move", OLD, NEW, "--apply", id]);
    assert.equal(refused.code, EXIT.conflict, refused.text);
    assert.ok(refused.text.includes(`${link} is a symlink, so nothing is moved: put a regular file there or remove it, then run this again`), refused.text);
    assert.equal(readlinkSync(link), target);
    assert.equal(existsSync(join(treeOf(env, OLD), ".git")), true);
    assert.equal(existsSync(treeOf(env, NEW)), false);
    assert.equal(existsSync(join(env.home, "leases", NEW)), false);
    assert.equal(existsSync(fileOf(env, OLD, "config.json")), true);
    if (!link.startsWith(join(env.home, "repos", NEW))) assert.equal(existsSync(join(env.home, "repos", NEW)), false);
    assert.equal(readFileSync(repoFile(env.home), "utf8").length > 0, true);
  });
}
