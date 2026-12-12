import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { moveRepositoryWork } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/move.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const DAY = 24 * 3600 * 1000;
const tree = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);
const chainDir = (env, key) => join(env.home, "leases/github.com/acme/widgets", key);
const goneFiles = (env, key) => readdirSync(chainDir(env, key)).filter((name) => name.startsWith("gone-"));
const state = (env) => previewCleanup(env.kit(), { only: "state" });

async function releasedThenGoneAfter(t, days) {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "a1" })).exit, 0);
  assert.equal((await release(env.kit(), { key: "ABC-1" })).exit, 0);
  env.clock.now += days * DAY;
  sh(env.repo, "worktree", "remove", tree(env, "a1"));
  sh(env.repo, "branch", "-D", "a1");
  return env;
}

test("D1044: a chain whose worktree and branch vanished a day ago is not a candidate although its release is old", async (t) => {
  const env = await releasedThenGoneAfter(t, 35);
  env.clock.now += DAY;
  const preview = await state(env);
  assert.deepEqual(preview.data.chains, []);
});

test("D1044: the first preview that sees the chain gone writes the marker and later previews count from it", async (t) => {
  const env = await releasedThenGoneAfter(t, 35);
  const seen = env.clock.now;
  await state(env);
  assert.deepEqual(goneFiles(env, "ABC-1"), ["gone-3.json"]);
  assert.deepEqual(JSON.parse(readFileSync(join(chainDir(env, "ABC-1"), "gone-3.json"), "utf8")), { v: 2, epoch: 3, gone_at: new Date(seen).toISOString() });
  env.clock.now = seen + 29 * DAY;
  assert.deepEqual((await state(env)).data.chains, []);
  env.clock.now = seen + 30 * DAY;
  const due = await state(env);
  assert.equal(due.data.chains.length, 1);
  assert.equal(JSON.parse(readFileSync(join(chainDir(env, "ABC-1"), "gone-3.json"), "utf8")).gone_at, new Date(seen).toISOString());
});

test("D1044: apply removes the records and the marker and never writes a marker", async (t) => {
  const env = await releasedThenGoneAfter(t, 1);
  await state(env);
  env.clock.now += 30 * DAY;
  const due = await state(env);
  const done = await applyCleanup(env.kit(), { id: due.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.deepEqual(readdirSync(chainDir(env, "ABC-1")), []);
});

test("D1044: a preview of worktrees only and an apply write no marker", async (t) => {
  const env = await releasedThenGoneAfter(t, 1);
  const preview = await previewCleanup(env.kit(), { only: "worktrees" });
  await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.deepEqual(goneFiles(env, "ABC-1"), []);
});

test("D1044: a worktree that comes back is not a candidate even with an old marker", async (t) => {
  const env = await releasedThenGoneAfter(t, 1);
  await state(env);
  env.clock.now += 31 * DAY;
  sh(env.repo, "worktree", "add", "-q", "-b", "a1", tree(env, "a1"), "main");
  assert.deepEqual((await state(env)).data.chains, []);
});

test("D1044: a corrupt marker is replaced by the next preview", async (t) => {
  const env = await releasedThenGoneAfter(t, 1);
  await state(env);
  writeFileSync(join(chainDir(env, "ABC-1"), "gone-3.json"), JSON.stringify({ v: 2, epoch: 3, gone_at: "never" }));
  env.clock.now += 5 * DAY;
  await state(env);
  assert.equal(JSON.parse(readFileSync(join(chainDir(env, "ABC-1"), "gone-3.json"), "utf8")).gone_at, new Date(env.clock.now).toISOString());
});

test("D1044: moving a repository drops the marker of a released chain with the old folder", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "feat/abc-1" })).exit, 0);
  assert.equal((await release(env.kit(), { key: "ABC-1" })).exit, 0);
  const dir = chainDir(env, "ABC-1");
  writeFileSync(join(dir, "gone-3.json"), JSON.stringify({ v: 2, epoch: 3, gone_at: new Date(env.clock.now).toISOString() }));
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  await moveRepositoryWork({ ...env.runtime(), from: { host: "github.com", owner: "acme", repo: "widgets" }, to: { host: "github.com", owner: "acme", repo: "gadgets" } });
  assert.equal(existsSync(dir), false);
});
