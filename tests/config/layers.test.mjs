import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { githubFeatures, identityFeed } from "../../plugins/calmer/skills/calmer/scripts/core/config/identity-feed.mjs";
import { ConfigError, layerPath, readLayer, readLayers, setKey, stampOf, unsetKey } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { repoId } from "../../plugins/calmer/skills/calmer/scripts/core/identity.mjs";
import { resolve } from "../../plugins/calmer/skills/calmer/scripts/core/registry/resolve.mjs";
import { GLOBAL_STAMP, IDENTITY, ORG_STAMP, REPO_STAMP, globalFile, layerDoc, orgFile, read, repoFile, tmpDir, world, write } from "./lib/world.mjs";

const args = (ctx, extra) => ({ home: ctx.home, identity: ctx.identity, atomic: ctx.atomic, registry: ctx.registry, ...extra });

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));
}

test("the layers live under the home and the stamps follow the path", (t) => {
  const { home } = world(t);
  assert.equal(layerPath(home, "global", IDENTITY), join(home, "config.json"));
  assert.equal(layerPath(home, "org", IDENTITY), join(home, "orgs/github.com/acme/config.json"));
  assert.equal(layerPath(home, "repo", IDENTITY), join(home, "repos/github.com/acme/widgets/config.json"));
  assert.deepEqual([stampOf("global", IDENTITY), stampOf("org", IDENTITY), stampOf("repo", IDENTITY)], [GLOBAL_STAMP, ORG_STAMP, REPO_STAMP]);
  assert.throws(() => layerPath(home, "org", { host: "local", owner: null, repo: "abc" }), /organization/);
  assert.throws(() => layerPath(home, "repo", { host: "github.com", owner: "..", repo: "x" }), /segment|\.\./);
  assert.throws(() => layerPath(home, "team", IDENTITY), /scope/);
});

test("a configured repository holds no config file and its layer is under the home", async (t) => {
  const ctx = world(t);
  await setKey(args(ctx, { scope: "repo", key: "profile", value: "flow" }));
  assert.deepEqual(walk(ctx.cwd), []);
  assert.equal(realpathSync(repoFile(ctx.home)), join(ctx.home, "repos/github.com/acme/widgets/config.json"));
});

test("a stamp that does not match the path is a hard error naming the path and the stamp", (t) => {
  const ctx = world(t);
  write(orgFile(ctx.home), layerDoc("org:github.com/other", {}));
  assert.throws(() => readLayer(args(ctx, { scope: "org" })), (error) => error instanceof ConfigError && error.message.includes(orgFile(ctx.home)) && error.message.includes("org:github.com/other"));
  write(repoFile(ctx.home), layerDoc(ORG_STAMP, {}, { active: true }));
  assert.throws(() => readLayer(args(ctx, { scope: "repo" })), /scope/);
});

test("a key on a wrong layer is an error on write and on read", async (t) => {
  const ctx = world(t);
  await assert.rejects(() => setKey(args(ctx, { scope: "global", key: "active", value: true })), /active.*repo/);
  await assert.rejects(() => setKey(args(ctx, { scope: "repo", key: "provider.github.hosts", value: ["github.com"] })), /provider\.github\.hosts.*global/);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { active: true }));
  assert.throws(() => readLayer(args(ctx, { scope: "global" })), /active/);
});

test("an unknown key, a value of the wrong type, a retired counter and a settings-only violation are refused", async (t) => {
  const ctx = world(t);
  await assert.rejects(() => setKey(args(ctx, { scope: "global", key: "nope.key", value: 1 })), /nope\.key/);
  await assert.rejects(() => setKey(args(ctx, { scope: "global", key: "size.limit", value: "many" })), /size\.limit/);
  await assert.rejects(() => setKey(args(ctx, { scope: "global", key: "permissions.merge", value: "always" })), /ask.*scoped.*never|one of/);
  write(globalFile(ctx.home), { ...layerDoc(GLOBAL_STAMP, {}), keys_version: 1 });
  assert.throws(() => readLayer(args(ctx, { scope: "global" })), /keys_version/);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, {}, { active: true }));
  assert.throws(() => readLayer(args(ctx, { scope: "global" })), /active/);
});

test("a write changes one key atomically and stores no source", async (t) => {
  const ctx = world(t);
  await setKey(args(ctx, { scope: "global", key: "size.limit", value: 300 }));
  await setKey(args(ctx, { scope: "global", key: "tracker.kind", value: "github" }));
  assert.deepEqual(read(globalFile(ctx.home)), { v: 2, scope: GLOBAL_STAMP, set: { "size.limit": 300, "tracker.kind": "github" } });
  assert.deepEqual(readdirSync(ctx.home), ["config.json"]);
  await setKey(args(ctx, { scope: "repo", key: "profile", value: "flow" }));
  assert.deepEqual(read(repoFile(ctx.home)), { v: 2, scope: REPO_STAMP, set: { profile: "flow" }, active: false });
  await setKey(args(ctx, { scope: "repo", key: "active", value: true }));
  assert.equal(read(repoFile(ctx.home)).active, true);
  assert.equal("active" in read(repoFile(ctx.home)).set, false);
});

test("a change above is seen below and nothing is copied down", async (t) => {
  const ctx = world(t);
  await setKey(args(ctx, { scope: "repo", key: "size.limit", value: 100 }));
  await setKey(args(ctx, { scope: "global", key: "profile", value: "flow" }));
  const layers = readLayers(args(ctx, {}));
  assert.deepEqual(resolve(layers, ctx.registry.rows, undefined, "profile"), { value: "flow", source: "global" });
  assert.equal("profile" in read(repoFile(ctx.home)).set, false);
  await setKey(args(ctx, { scope: "global", key: "profile", value: "scrum" }));
  assert.deepEqual(resolve(readLayers(args(ctx, {})), ctx.registry.rows, undefined, "profile"), { value: "scrum", source: "global" });
});

test("a tombstone is stored by a write and removed by inheriting again", async (t) => {
  const ctx = world(t);
  await setKey(args(ctx, { scope: "repo", key: "reviewers", value: { b: null } }));
  assert.deepEqual(read(repoFile(ctx.home)).set.reviewers, { b: null });
  assert.deepEqual(await unsetKey(args(ctx, { scope: "repo", key: "reviewers", entry: "b" })), { changed: true });
  assert.deepEqual(read(repoFile(ctx.home)).set.reviewers, {});
  assert.deepEqual(await unsetKey(args(ctx, { scope: "repo", key: "reviewers" })), { changed: true });
  assert.equal("reviewers" in read(repoFile(ctx.home)).set, false);
  assert.deepEqual(await unsetKey(args(ctx, { scope: "org", key: "reviewers" })), { changed: false });
});

test("a corrupt file, a newer format and a file that holds a token are all handled", async (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), "{not json");
  assert.throws(() => readLayer(args(ctx, { scope: "global" })), (error) => error instanceof ConfigError && /JSON/.test(error.message) && error.message.includes("corrupt"));
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, {}, {}));
  writeFileSync(globalFile(ctx.home), JSON.stringify({ v: 9, scope: GLOBAL_STAMP, set: {} }));
  assert.throws(() => readLayer(args(ctx, { scope: "global" })), (error) => error.exitCode === 6);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, {}));
  await setKey(args(ctx, { scope: "global", key: "tracker.hint", value: `see ${"ghp_SEEDEDTOKENSEEDEDTOKENSEEDEDTOKEN1234"}` }));
  assert.ok(!readFileSync(globalFile(ctx.home), "utf8").includes("ghp_SEEDEDTOKEN"));
});

test("C142: policy comes from the user's layers only and a file in the working tree changes nothing", async (t) => {
  const ctx = world(t);
  await setKey(args(ctx, { scope: "global", key: "permissions.merge", value: "ask" }));
  const hostile = layerDoc(REPO_STAMP, { "permissions.merge": "never", reviewers: { x: {} } }, { active: true });
  for (const name of [".calmer/config.json", "calmer.json", "config.json", ".claude/calmer.json", "repos/github.com/acme/widgets/config.json"]) write(join(ctx.cwd, name), hostile);
  const layers = readLayers(args(ctx, { cwd: ctx.cwd }));
  assert.equal(layers.length, 1);
  assert.deepEqual(resolve(layers, ctx.registry.rows, { profile: { id: "flow", flags: {}, uses: ["change-host"], inertReasons: {} }, capabilities: ["change-host"], clients: [] }, "permissions.merge"), { value: "ask", source: "global" });
});

function git(cwd, ...gitArgs) {
  const result = spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...gitArgs], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

const realExec = { run: (tool, runArgs, { cwd } = {}) => spawnSync(tool, runArgs, { cwd, encoding: "utf8" }) };

test("a main checkout and a linked worktree of one clone resolve the same layer", (t) => {
  const root = tmpDir(t, "feed-");
  git(root, "init", "-q", "-b", "main");
  git(root, "commit", "-q", "--allow-empty", "-m", "x");
  git(root, "remote", "add", "origin", "git@github.com:acme/widgets.git");
  const linked = join(tmpDir(t, "feed-wt-"), "wt");
  git(root, "worktree", "add", "-q", linked, "-b", "feature");
  const main = identityFeed({ exec: realExec, cwd: root });
  const other = identityFeed({ exec: realExec, cwd: linked });
  assert.deepEqual(main.identity, { host: "github.com", owner: "acme", repo: "widgets" });
  assert.deepEqual(other.identity, main.identity);
  assert.notEqual(main.root, other.root);
});

test("a repository with no origin gets local/<hash> and a worktree of it shares that hash", (t) => {
  const root = tmpDir(t, "feed-local-");
  git(root, "init", "-q", "-b", "main");
  git(root, "commit", "-q", "--allow-empty", "-m", "x");
  const linked = join(tmpDir(t, "feed-local-wt-"), "wt");
  git(root, "worktree", "add", "-q", linked, "-b", "feature");
  const main = identityFeed({ exec: realExec, cwd: root });
  assert.equal(main.identity.host, "local");
  assert.match(repoId(main.identity), /^local\/[0-9a-f]{16}$/);
  assert.deepEqual(identityFeed({ exec: realExec, cwd: linked }).identity, main.identity);
  assert.equal(identityFeed({ exec: realExec, cwd: tmpDir(t, "not-a-repo-") }), null);
});

test("a host without a provider gets no GitHub features and a local repository never does", () => {
  assert.equal(githubFeatures({ host: "github.com", owner: "a", repo: "b" }, ["github.com"]), true);
  assert.equal(githubFeatures({ host: "ghe.example.com", owner: "a", repo: "b" }, ["github.com"]), false);
  assert.equal(githubFeatures({ host: "local", owner: null, repo: "abc" }, ["local", "github.com"]), false);
});

test("a layer file with an unknown key reads without it and names the key, while a write of that key stays refused", async (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "nope.key": 1, "size.limit": 300, "other.key": true }));
  const layer = readLayer(args(ctx, { scope: "global" }));
  assert.deepEqual(layer.set, { "size.limit": 300 });
  assert.deepEqual(layer.ignored, ["nope.key", "other.key"]);
  assert.deepEqual(Object.keys(layer), ["v", "scope", "set"]);
  await assert.rejects(() => setKey(args(ctx, { scope: "global", key: "nope.key", value: 1 })), /nope\.key/);
  assert.deepEqual(read(globalFile(ctx.home)).set, { "nope.key": 1, "size.limit": 300, "other.key": true });
  await setKey(args(ctx, { scope: "global", key: "size.limit", value: 250 }));
  assert.deepEqual(read(globalFile(ctx.home)).set, { "size.limit": 250, "nope.key": 1, "other.key": true });
  await unsetKey(args(ctx, { scope: "global", key: "size.limit" }));
  assert.deepEqual(read(globalFile(ctx.home)).set, { "nope.key": 1, "other.key": true });
});

test("a known key on the wrong layer is still an error on read", (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "nope.key": 1, "permissions.merge": "ask", "provider.github.hosts": "x" }));
  assert.throws(() => readLayer(args(ctx, { scope: "global" })), /provider\.github\.hosts/);
});
