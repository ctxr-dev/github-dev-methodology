import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { resolveRepository } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repository.mjs";
import { makeEnv } from "./lib/env.mjs";

function recordingGit(env) {
  const seen = [];
  const exec = { ...env.exec, run: (file, args, options) => (seen.push(args), env.exec.run(file, args, options)) };
  return { git: createGit({ exec }), seen };
}

const revParses = (seen) => seen.filter((args) => args.includes("rev-parse"));

test("a work tree resolves with one rev-parse and two config reads", (t) => {
  const env = makeEnv(t);
  const { git, seen } = recordingGit(env);
  assert.equal(resolveRepository({ git, cwd: env.repo }).isMain, true);
  assert.equal(revParses(seen).length, 1);
  assert.equal(seen.length, 3);
});

test("a folder inside the git folder or outside any work tree asks git once and is no repository", (t) => {
  const env = makeEnv(t);
  for (const cwd of [join(env.repo, ".git"), env.base]) {
    const { git, seen } = recordingGit(env);
    assert.equal(resolveRepository({ git, cwd }), null, cwd);
    assert.equal(seen.length, 1, cwd);
  }
});

test("a bare repository is no repository", (t) => {
  const env = makeEnv(t);
  const { git } = recordingGit(env);
  assert.equal(resolveRepository({ git, cwd: env.bare }), null);
});
