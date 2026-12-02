import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, exits, ok } from "../../e2e/scenarios/lib/cli.mjs";
import { sessionContext } from "../../e2e/scenarios/lib/hooks.mjs";
import { createWorld } from "../../e2e/scenarios/lib/world.mjs";

const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-activation" };
const CLIENTS = ["claude", "codex"];

const repoLayer = (world, repo) => JSON.parse(readFileSync(join(world.home, "repos", "github.com", repo.slug, "config.json"), "utf8"));
const previewOf = (result) => JSON.parse(result.stdout).data.preview;
const contexts = (world, repo) => CLIENTS.map((client) => sessionContext(world, { client, cwd: repo.dir }));

test("a repository that was never set up stays silent: no context on any client and no layer file", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  assert.deepEqual(contexts(world, repo), ["", ""]);
  assert.equal(existsSync(join(world.home, "repos")), false);
  world.gh.assertNoCalls();
});

test("init --answers activates the repository at its own layer and the session start speaks", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init");
  const layer = repoLayer(world, repo);
  assert.equal(layer.active, true);
  assert.deepEqual(layer.set, {});
  for (const text of contexts(world, repo)) assert.notEqual(text, "");
});

test("init --decline where Calmer is not set up writes active false at once and the session stays silent", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  const declined = ok(world.calmer(["init", "--decline"], { cwd: repo.dir }), "decline");
  assert.match(declined.stdout, /Calmer stays off in this repository/);
  assert.equal(repoLayer(world, repo).active, false);
  assert.deepEqual(contexts(world, repo), ["", ""]);
});

test("declining an activated repository is an authority change: a preview with the config entry active, no file change and exit 4, until --apply", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init");
  const before = readFileSync(join(world.home, "repos", "github.com", repo.slug, "config.json"), "utf8");
  const preview = exits(world.calmer(["init", "--decline", "--json"], { cwd: repo.dir, extra: SESSION }), 4, "decline preview");
  assert.match(exits(world.calmer(["init", "--decline"], { cwd: repo.dir, extra: SESSION }), 4, "decline preview text").stdout, /This removes all your locks in this repo/);
  assert.deepEqual(previewOf(preview).touches, [{ type: "config", ref: "active", from: "true", to: "false" }]);
  assert.equal(readFileSync(join(world.home, "repos", "github.com", repo.slug, "config.json"), "utf8"), before);
  for (const text of contexts(world, repo)) assert.notEqual(text, "");
  const applied = ok(world.calmer(["init", "--apply", previewOf(preview).id], { cwd: repo.dir, extra: SESSION }), "decline apply");
  assert.match(applied.stdout, /Applied/);
  assert.equal(repoLayer(world, repo).active, false);
  assert.deepEqual(contexts(world, repo), ["", ""]);
});

test("a lock answer in init --answers goes through the preview path and the layer stays unchanged until --apply", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  const preview = exits(world.calmer(["init", "--answers", answers(["Q5.0", "balanced"]), "--json"], { cwd: repo.dir, extra: SESSION }), 4, "card preview");
  assert.equal(existsSync(join(world.home, "repos")), false);
  const touched = previewOf(preview).touches.map((touch) => touch.ref);
  assert.deepEqual(touched, ["permissions.commit", "permissions.push", "permissions.pr", "permissions.merge", "permissions.auto_merge"]);
  ok(world.calmer(["init", "--apply", previewOf(preview).id], { cwd: repo.dir, extra: SESSION }), "card apply");
  const layer = repoLayer(world, repo);
  assert.equal(layer.active, true);
  assert.equal(layer.set["permissions.push"], "scoped");
});
