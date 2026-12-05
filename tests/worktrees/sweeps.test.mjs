import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const LAYOUT = (env) => join(env.home, "worktrees/github.com/acme/widgets");
const NO_ENTRY_POINT = "not run: this client has no runnable cleanup entry point in the repository";

const gitRun = (repo, ...args) => spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });

test("a calmer-locked worktree survives the forced removal that a client sweep runs", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-6", branch: "b6" });
  const path = join(LAYOUT(env), "b6");
  const removal = gitRun(env.repo, "worktree", "remove", "--force", path);
  assert.notEqual(removal.status, 0);
  assert.match(removal.stderr, /locked/);
  assert.equal(existsSync(join(path, "README.md")), true);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-6/);
});

test("a calmer-locked worktree survives an immediate prune of every worktree record", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-7", branch: "b7" });
  assert.equal(gitRun(env.repo, "worktree", "prune", "--expire=now").status, 0);
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-7/);
});

for (const client of ["claude", "codex", "omp"]) {
  test(`${client} own cleanup run on a calmer-locked worktree`, { skip: NO_ENTRY_POINT }, () => {});
}
