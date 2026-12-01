import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { git, makeEnv } from "../worktrees/lib/env.mjs";
import { load } from "./lib/paths.mjs";

const { run: runStatus } = await load("commands/status.mjs");
const { run: runWork } = await load("commands/work.mjs");

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const BROKEN = "calmer: a configuration layer is corrupt";

function ctxWithBrokenProfile(env) {
  const reads = { profile: 0 };
  const ctx = { output, runtime: env.runtime() };
  Object.defineProperty(ctx, "profile", {
    get() {
      reads.profile += 1;
      throw new Error(BROKEN);
    },
  });
  return { ctx, reads };
}

test("status shows the worktrees when no lease needs a pull request, even if the profile cannot be read", async (t) => {
  const env = makeEnv(t);
  git(env.repo, "worktree", "add", "--detach", join(env.base, "stray"), "HEAD");
  const { ctx, reads } = ctxWithBrokenProfile(env);
  const result = await runStatus([], ctx);
  assert.equal(result.exit, 0, result.lines?.join("\n"));
  assert.deepEqual(result.data.foreign.map((row) => row.path.split("/").pop()), ["stray"]);
  assert.equal(reads.profile, 0);
});

test("status reads the profile only once a lease needs the pull request, and then reports the failure", async (t) => {
  const env = makeEnv(t);
  const worked = await runWork(["ABC-1", "--branch", "feat/abc-one"], { output, runtime: env.runtime() });
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  const { ctx, reads } = ctxWithBrokenProfile(env);
  await assert.rejects(() => runStatus([], ctx), new RegExp(BROKEN));
  assert.equal(reads.profile, 1);
});
