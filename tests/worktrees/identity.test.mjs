import assert from "node:assert/strict";
import { mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { resolveFromPayload, resolveRepository, rootCommitOf, leaseForPath } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repository.mjs";
import { worktreeOverrideCheck } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const gitOf = (env) => createGit({ exec: env.exec });

test("origin is read from the common config, so insteadOf does not change it", (t) => {
  const env = makeEnv(t);
  sh(env.repo, "config", "url.https://mirror.example/.insteadOf", "https://github.com/");
  const repo = resolveRepository({ git: gitOf(env), cwd: env.repo });
  assert.deepEqual(repo.identity, { host: "github.com", owner: "acme", repo: "widgets" });
  assert.equal(repo.originUrl, "https://github.com/acme/widgets.git");
});

test("linked, detached, nested and subdirectory worktrees resolve one identity and only the main checkout is main", (t) => {
  const env = makeEnv(t);
  const linked = join(env.base, "linked");
  const detached = join(env.base, "detached");
  const nested = join(env.repo, ".claude", "worktrees", "x");
  sh(env.repo, "worktree", "add", "-q", "-b", "linked", linked);
  sh(env.repo, "worktree", "add", "-q", "--detach", detached);
  mkdirSync(dirname(nested), { recursive: true });
  sh(env.repo, "worktree", "add", "-q", "-b", "nested", nested);
  mkdirSync(join(env.repo, "sub"));
  const git = gitOf(env);
  const main = resolveRepository({ git, cwd: env.repo });
  assert.equal(main.isMain, true);
  for (const cwd of [linked, detached, nested, join(env.repo, "sub")]) {
    const found = resolveRepository({ git, cwd });
    assert.equal(found.id, main.id, cwd);
    assert.equal(found.commonDir, main.commonDir);
    assert.equal(found.isMain, cwd === join(env.repo, "sub"), cwd);
  }
  assert.equal(resolveRepository({ git, cwd: nested }).mainRoot, realpathSync(env.repo));
});

test("two clones of one remote have the same identity and two no-origin clones differ", (t) => {
  const env = makeEnv(t);
  const git = gitOf(env);
  const clone = join(env.base, "clone");
  sh(env.base, "clone", "-q", env.bare, clone);
  sh(clone, "remote", "set-url", "origin", "https://github.com/acme/widgets.git");
  assert.equal(resolveRepository({ git, cwd: clone }).id, resolveRepository({ git, cwd: env.repo }).id);
  const bare = makeEnv(t, { origin: null });
  sh(bare.repo, "remote", "remove", "origin");
  const first = resolveRepository({ git: gitOf(bare), cwd: bare.repo });
  const second = join(bare.base, "second");
  sh(bare.base, "clone", "-q", bare.repo, second);
  sh(second, "remote", "remove", "origin");
  const other = resolveRepository({ git: gitOf(bare), cwd: second });
  assert.equal(first.identity.host, "local");
  assert.match(first.id, /^local\/[0-9a-f]{16}$/);
  assert.notEqual(first.id, other.id);
  const linked = join(bare.base, "linked");
  sh(bare.repo, "worktree", "add", "-q", "-b", "l", linked);
  assert.equal(resolveRepository({ git: gitOf(bare), cwd: linked }).id, first.id);
  assert.match(rootCommitOf(gitOf(bare), bare.repo), /^[0-9a-f]{40}$/);
});

test("a cwd inside the git folder or outside a work tree is no repo", (t) => {
  const env = makeEnv(t);
  const git = gitOf(env);
  assert.equal(resolveRepository({ git, cwd: join(env.repo, ".git") }), null);
  assert.equal(resolveRepository({ git, cwd: env.base }), null);
});

test("the payload decides the repository, not the hook process folder", (t) => {
  const a = makeEnv(t);
  const b = makeEnv(t, { origin: "https://github.com/other/repo-b.git" });
  const found = resolveFromPayload({ git: gitOf(a), payload: { cwd: b.repo } });
  assert.equal(found.id, "github.com/other/repo-b");
  assert.equal(resolveFromPayload({ git: gitOf(a), payload: {} }), null);
});

test("a worktreeConfig override of origin is reported", (t) => {
  const env = makeEnv(t);
  const linked = join(env.base, "linked");
  sh(env.repo, "worktree", "add", "-q", "-b", "wc", linked);
  sh(env.repo, "config", "extensions.worktreeConfig", "true");
  sh(linked, "config", "--worktree", "remote.origin.url", "https://github.com/acme/forked.git");
  const git = gitOf(env);
  assert.equal(worktreeOverrideCheck(resolveRepository({ git, cwd: linked })).level, "warn");
  assert.equal(worktreeOverrideCheck(resolveRepository({ git, cwd: env.repo })).level, "ok");
});

test("a worktree maps to its lease by path and common dir and never by branch", (t) => {
  const env = makeEnv(t);
  const repo = resolveRepository({ git: gitOf(env), cwd: env.repo });
  const head = { path: "/somewhere/wt", common_dir: repo.commonDir, branch: "old-name" };
  assert.equal(leaseForPath([head], { path: "/somewhere/wt", commonDir: repo.commonDir }), head);
  assert.equal(leaseForPath([head], { path: "/somewhere/other", commonDir: repo.commonDir }), null);
  assert.equal(leaseForPath([head], { path: "/somewhere/wt", commonDir: "/another/.git" }), null);
});
