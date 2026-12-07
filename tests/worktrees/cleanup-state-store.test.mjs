import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { asideTarget, openStore, storePath } from "../../plugins/calmer/skills/calmer/scripts/core/request/store.mjs";
import { makeEnv } from "./lib/env.mjs";

const GARBAGE = Buffer.alloc(8192, "this is not a database ");
const where = (env, login) => storePath(env.home, { host: "github.com", login });
const ensureDirectory = async (dir) => mkdirSync(dir, { recursive: true });

function damage(env, login) {
  const path = where(env, login);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, GARBAGE);
  return path;
}

test("a state preview lists a damaged rate-limit file and moves nothing", async (t) => {
  const env = makeEnv(t);
  const path = damage(env, "alice");
  const preview = await previewCleanup(env.kit(), { only: "state" });
  assert.deepEqual(preview.data.stores.map(({ host, login, state }) => [host, login, state]), [["github.com", "alice", "damaged"]]);
  assert.ok(preview.lines.includes(`  rate-limit file ${path} is damaged: apply renames it aside`));
  assert.equal(existsSync(path), true);
  assert.equal(existsSync(asideTarget(path, env.clock.now)), false);
});

test("apply renames the damaged rate-limit file aside and leaves a healthy one where it is", async (t) => {
  const env = makeEnv(t);
  const path = damage(env, "alice");
  (await openStore(where(env, "bob"), { ensureDirectory })).close();
  const preview = await previewCleanup(env.kit(), { only: "state" });
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(existsSync(path), false);
  assert.deepEqual(readFileSync(asideTarget(path, env.clock.now)), GARBAGE);
  assert.equal(existsSync(where(env, "bob")), true);
  assert.match(done.lines.join("\n"), /removed .*ratelimit\.sqlite/);
});

test("a cleanup of worktrees only and a cleanup with no damaged file read no store", async (t) => {
  const env = makeEnv(t);
  const path = damage(env, "alice");
  const worktreesOnly = await previewCleanup(env.kit(), { only: "worktrees" });
  assert.deepEqual(worktreesOnly.data.stores, []);
  (await openStore(where(env, "bob"), { ensureDirectory })).close();
  writeFileSync(path, "");
  const none = await previewCleanup(env.kit(), { only: "state" });
  assert.deepEqual(none.data.stores, []);
});

test("a rate-limit file that is healthy again at apply is skipped and the exit is non-zero", async (t) => {
  const env = makeEnv(t);
  const path = damage(env, "alice");
  const preview = await previewCleanup(env.kit(), { only: "state" });
  writeFileSync(path, "");
  (await openStore(path, { ensureDirectory })).close();
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.notEqual(done.exit, 0);
  assert.match(done.lines.join("\n"), /skipped .*ratelimit\.sqlite: it changed after the preview/);
  assert.equal(existsSync(path), true);
  assert.equal(existsSync(asideTarget(path, env.clock.now)), false);
});

test("a taken aside name fails that file and keeps it where it is", async (t) => {
  const env = makeEnv(t);
  const path = damage(env, "alice");
  const preview = await previewCleanup(env.kit(), { only: "state" });
  writeFileSync(asideTarget(path, env.clock.now), "earlier");
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.notEqual(done.exit, 0);
  assert.match(done.lines.join("\n"), /already exists/);
  assert.equal(existsSync(path), true);
});
