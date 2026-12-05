import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { run as runAdopt } from "../../plugins/calmer/skills/calmer/scripts/commands/adopt.mjs";
import { runtimeOf } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
import { git, makeEnv, SESSION_A } from "./lib/env.mjs";

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };

test("the gh login is read from the context only when a command asks for it", () => {
  let reads = 0;
  const ctx = { accountHome: "/nowhere", home: "/tmp/calmer-seams-home", exec: { run: () => ({ status: 1, stdout: "" }) }, atomic: {} };
  Object.defineProperty(ctx, "login", { get() { reads += 1; return "dev"; }, enumerable: false });
  const { runtime } = runtimeOf(ctx);
  assert.equal(reads, 0);
  assert.equal(runtime.login, "dev");
  assert.equal(reads, 1);
});

test("adopt compares the pull request author with the login of the context", async (t) => {
  const env = makeEnv(t);
  git(env.repo, "worktree", "add", "-q", "-b", "ABC-1-fix", join(env.base, "tree"));
  const pull = { author: "someone", state: "open", number: 3 };
  const runtimeFor = (login) => env.runtime(SESSION_A, { login, config: () => undefined, evidence: { pullFor: async () => pull } });
  const refused = await runAdopt(["ABC-1"], { output, runtime: runtimeFor("dev") });
  assert.equal(refused.exit, 1);
  assert.match(refused.lines.join("\n"), /the pull request belongs to someone, not to dev/);
  const unreadable = runtimeFor(undefined);
  Object.defineProperty(unreadable, "login", { get() { throw new Error("gh is not signed in"); }, enumerable: true });
  const answered = await runAdopt(["ABC-1"], { output, runtime: unreadable });
  assert.doesNotMatch(answered.lines.join("\n"), /belongs to|not signed in/);
});
