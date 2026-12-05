import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { run as runAdopt } from "../../plugins/calmer/skills/calmer/scripts/commands/adopt.mjs";
import { run as runWork } from "../../plugins/calmer/skills/calmer/scripts/commands/work.mjs";
import { run as runWorktrees } from "../../plugins/calmer/skills/calmer/scripts/commands/worktrees.mjs";
import { runtimeOf } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
import { git, makeEnv, SESSION_A } from "./lib/env.mjs";

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };

const flatCtx = (env, settings = {}, extra = {}) => ({
  output,
  ...env.runtime(SESSION_A, { config: (key) => ({ "worktrees.copy_list": [], ...settings })[key], ...extra }),
});

const leaseCount = (env) => env.kit().chains.summary(env.kit().repository.identity).length;

test("work renders the branch name from naming.branch with --type and --title", async (t) => {
  const env = makeEnv(t);
  const worked = await runWork(["ABC-123", "--type", "feat", "--title", "Fix login"], flatCtx(env));
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  assert.ok(worked.lines.includes("branch: feat/ABC-123-fix-login"), worked.lines.join("\n"));
});

test("the title comes from the tracker issue when --title is not given", async (t) => {
  const env = makeEnv(t);
  const issues = { get: async (number) => ({ number, title: "Null pointer", body: "", labels: [], kind: "bug" }) };
  const worked = await runWork(["42"], flatCtx(env, {}, { issues }));
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  assert.ok(worked.lines.includes("branch: 42-null-pointer"), worked.lines.join("\n"));
});

test("a rendered name that another key holds gets a numeric suffix", async (t) => {
  const env = makeEnv(t);
  assert.equal((await runWork(["ABC-9", "--branch", "ABC-123-fix-login"], flatCtx(env))).exit, 0);
  const worked = await runWork(["ABC-123", "--title", "Fix login"], flatCtx(env));
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  assert.ok(worked.lines.includes("branch: ABC-123-fix-login-2"), worked.lines.join("\n"));
});

test("a branch pattern that needs a title says how to supply it and writes no lease", async (t) => {
  const env = makeEnv(t);
  const refused = await runWork(["ABC-5"], flatCtx(env));
  assert.equal(refused.exit, 2);
  assert.match(refused.lines.join("\n"), /needs a value for: title: give it with --title or --type, or name the branch with --branch/);
  assert.equal(leaseCount(env), 0);
});

test("runtimeOf reads naming.key_pattern and work accepts a key of that shape", async (t) => {
  const env = makeEnv(t);
  const settings = { "naming.key_pattern": "PROJ_\\d+" };
  assert.equal(runtimeOf(flatCtx(env, settings)).runtime.keyPattern, "PROJ_\\d+");
  assert.equal((await runWork(["PROJ_12", "--title", "Fix"], flatCtx(env))).exit, 2);
  const worked = await runWork(["PROJ_12", "--title", "Fix"], flatCtx(env, settings));
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  assert.match(worked.lines[0], /^lease: PROJ_12 held by claude session sess-A at /);
});

test("worktrees add refuses a branch name that holds two keys until --key says which", async (t) => {
  const env = makeEnv(t);
  const ambiguous = await runWorktrees(["add", "ABC-1-and-ABC-2-fix"], flatCtx(env));
  assert.equal(ambiguous.exit, 4);
  assert.match(ambiguous.lines.join("\n"), /the name holds 2 keys: ABC-1 and ABC-2/);
  assert.equal(leaseCount(env), 0);
  const chosen = await runWorktrees(["add", "ABC-1-and-ABC-2-fix", "--key", "ABC-1"], flatCtx(env));
  assert.equal(chosen.exit, 0, chosen.lines?.join("\n"));
});

test("adopt refuses a worktree whose branch name holds two keys and names both", async (t) => {
  const env = makeEnv(t);
  git(env.repo, "worktree", "add", "-q", "-b", "ABC-1-and-ABC-2-fix", join(env.base, "stray"));
  const asked = await runAdopt(["ABC-1"], flatCtx(env));
  assert.equal(asked.exit, 4);
  assert.match(asked.lines.join("\n"), /the name holds 2 keys: ABC-1 and ABC-2/);
  assert.equal(leaseCount(env), 0);
});
