import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { identityFeed } from "../../plugins/calmer/skills/calmer/scripts/core/config/identity-feed.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { resolveRepository } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repository.mjs";
import { tmpDir } from "./lib/world.mjs";

const ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const IDENTITY = ["-c", "user.name=T", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false"];

function git(cwd, ...gitArgs) {
  const result = spawnSync("git", [...IDENTITY, ...gitArgs], { cwd, encoding: "utf8", env: ENV });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

const exec = { run: (tool, runArgs, { cwd } = {}) => spawnSync(tool, runArgs, { cwd, encoding: "utf8", env: ENV }) };
const leaseSide = (cwd) => resolveRepository({ git: createGit({ exec }), cwd });
const localHash = (folder) => createHash("sha256").update(realpathSync(folder)).digest("hex").slice(0, 16);

function clone(t, { origin = null } = {}) {
  const root = realpathSync(tmpDir(t, "agree-"));
  git(root, "init", "-q", "-b", "main");
  git(root, "commit", "-q", "--allow-empty", "-m", "x");
  if (origin !== null) git(root, "remote", "add", "origin", origin);
  const linked = join(realpathSync(tmpDir(t, "agree-wt-")), "wt");
  git(root, "worktree", "add", "-q", "-b", "feature", linked);
  const sub = join(root, "sub");
  mkdirSync(sub);
  return { root, linked, sub };
}

test("D145: with no origin the config layer and the lease code name the same local folder from the main checkout, a linked worktree and a subfolder", (t) => {
  const { root, linked, sub } = clone(t);
  const expected = { host: "local", owner: null, repo: localHash(join(root, ".git")) };
  for (const cwd of [root, linked, sub]) {
    assert.deepEqual(leaseSide(cwd).identity, expected, `lease side in ${cwd}`);
    assert.deepEqual(identityFeed({ exec, cwd })?.identity, expected, `config side in ${cwd}`);
  }
});

test("D145: the local folder does not depend on the folder name of the main checkout, only on the git common dir", (t) => {
  const { root, linked } = clone(t);
  const fromLinked = identityFeed({ exec, cwd: linked }).identity;
  assert.notEqual(fromLinked.repo, localHash(root));
  assert.equal(fromLinked.repo, leaseSide(root).identity.repo);
});

test("D144: a per-worktree origin override changes neither side's identity", (t) => {
  const { root, linked } = clone(t);
  git(root, "config", "extensions.worktreeConfig", "true");
  git(linked, "config", "--worktree", "remote.origin.url", "git@github.com:other/override.git");
  const expected = { host: "local", owner: null, repo: localHash(join(root, ".git")) };
  assert.deepEqual(leaseSide(linked).identity, expected);
  assert.deepEqual(identityFeed({ exec, cwd: linked })?.identity, expected);
});

test("a repository with an origin gives the same identity on both sides from every checkout", (t) => {
  const { root, linked, sub } = clone(t, { origin: "git@github.com:acme/widgets.git" });
  for (const cwd of [root, linked, sub]) {
    assert.deepEqual(identityFeed({ exec, cwd })?.identity, leaseSide(cwd).identity);
    assert.deepEqual(leaseSide(cwd).identity, { host: "github.com", owner: "acme", repo: "widgets" });
  }
});

test("the feed reports the checkout root it was asked from and nothing for a folder that is no repository", (t) => {
  const { root, linked } = clone(t);
  assert.equal(identityFeed({ exec, cwd: linked }).root, linked);
  assert.equal(identityFeed({ exec, cwd: root }).root, root);
  assert.equal(identityFeed({ exec, cwd: realpathSync(tmpDir(t, "agree-none-")) }), null);
});
