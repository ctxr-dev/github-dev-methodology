import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run as runAdopt } from "../../plugins/calmer/skills/calmer/scripts/commands/adopt.mjs";
import { run as runCleanup } from "../../plugins/calmer/skills/calmer/scripts/commands/cleanup.mjs";
import { run as runRelease } from "../../plugins/calmer/skills/calmer/scripts/commands/release.mjs";
import { run as runWork } from "../../plugins/calmer/skills/calmer/scripts/commands/work.mjs";
import { run as runWorktrees } from "../../plugins/calmer/skills/calmer/scripts/commands/worktrees.mjs";
import { NO_HOME_MESSAGE } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
import { makeEnv, SESSION_B } from "./lib/env.mjs";

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const ctxOf = (env, session, extra) => ({ output, runtime: env.runtime(session, extra) });

test("work, list, add, repair, adopt and release run end to end through the command files", async (t) => {
  const env = makeEnv(t);
  const worked = await runWork(["ABC-1", "--branch", "feat/abc-one"], ctxOf(env));
  assert.equal(worked.exit, 0, worked.lines?.join("\n"));
  assert.match(worked.lines[0], /^lease: ABC-1 held by claude session sess-A at /);
  const added = await runWorktrees(["add", "feat/ABC-2-two"], ctxOf(env));
  assert.equal(added.exit, 0, added.lines?.join("\n"));
  const listed = await runWorktrees(["list"], ctxOf(env));
  assert.equal(listed.exit, 0);
  assert.ok(listed.lines.some((line) => line.includes("ABC-1 held feat/abc-one")));
  assert.ok(listed.lines.some((line) => line.includes("ABC-2 held feat/ABC-2-two")));
  assert.deepEqual((await runWorktrees(["repair"], ctxOf(env))).lines, ["nothing to repair"]);
  const asked = await runAdopt(["ABC-1"], ctxOf(env, SESSION_B));
  assert.equal(asked.exit, 4);
  assert.equal((await runAdopt(["ABC-1", "--confirm"], ctxOf(env, SESSION_B))).exit, 0);
  assert.equal((await runRelease(["ABC-1"], ctxOf(env, SESSION_B))).exit, 0);
  assert.equal(existsSync(join(env.home, "worktrees/github.com/acme/widgets/feat-abc-one")), true);
});

test("cleanup previews, applies by id and offers the state mode", async (t) => {
  const env = makeEnv(t);
  const preview = await runCleanup([], ctxOf(env));
  assert.equal(preview.exit, 0);
  assert.match(preview.lines.join("\n"), /preview-id: [0-9a-f]{16}/);
  const applied = await runCleanup(["--apply", preview.data.previewId], ctxOf(env));
  assert.equal(applied.exit, 0, applied.lines?.join("\n"));
  assert.equal((await runCleanup(["--only", "state"], ctxOf(env))).exit, 0);
  assert.equal((await runCleanup(["--apply", "0123456789abcdef"], ctxOf(env))).exit, 1);
});

test("bad usage, an account without a Calmer home and a folder outside a repository all exit 2", async (t) => {
  const env = makeEnv(t);
  assert.equal((await runWork([], ctxOf(env))).exit, 2);
  assert.equal((await runWork(["not a key"], ctxOf(env))).exit, 2);
  assert.equal((await runWork(["ABC-1", "--branch"], ctxOf(env))).exit, 2);
  assert.equal((await runWorktrees(["bogus"], ctxOf(env))).exit, 2);
  assert.equal((await runWorktrees(["add"], ctxOf(env))).exit, 2);
  assert.equal((await runAdopt([], ctxOf(env))).exit, 2);
  assert.equal((await runRelease([], ctxOf(env))).exit, 2);
  assert.equal((await runCleanup(["--only", "x"], ctxOf(env))).exit, 2);
  const unset = await runWork(["ABC-1"], { output, accountHome: join(env.base, "no-account") });
  assert.deepEqual([unset.exit, unset.lines], [2, [NO_HOME_MESSAGE]]);
  const outside = await runWork(["ABC-1"], { output, runtime: env.runtime(undefined, { cwd: env.base }) });
  assert.equal(outside.exit, 2);
  assert.match(outside.lines[0], /not inside the work tree/);
});
