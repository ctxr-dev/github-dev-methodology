import assert from "node:assert/strict";
import { test } from "node:test";
import { BROKEN_REASON, createHandlers } from "../../plugins/calmer/omp/handlers.js";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { GIT_READ_LIMIT_MS, GitReadCut } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-git.mjs";
import { CLIENTS, countingExec, hookWorld, judge } from "./lib/hook-world.mjs";
import { bashCall, fakeCtx } from "./lib/omp-tree.mjs";
import { masker } from "./lib/secret-env.mjs";

const PUSH_COMMAND = "git push origin feat/x";
const PUSH_URL_WORDS = Object.freeze(["remote", "get-url", "--push", "--all"]);
const CUT_RESULT = Object.freeze({ status: null, signal: "SIGTERM", stdout: "", stderr: "", error: Object.freeze({ code: "ETIMEDOUT" }) });
const READ_TOOLS = Object.freeze(["git", "gh"]);
const CALLS = Object.freeze(["git commit -m x", PUSH_COMMAND, "git push origin main", "git push", "git merge feat/y", "gh pr create --fill", "gh pr merge 5 --squash"]);

const isPushUrlRead = (tool, args) => tool === "git" && PUSH_URL_WORDS.every((word) => args.includes(word));

function hangingPushUrl(exec) {
  const limits = [];
  const hung = Object.freeze({
    ...exec,
    run: (tool, args, options) => {
      if (!isPushUrlRead(tool, args)) return exec.run(tool, args, options);
      limits.push(options?.timeout);
      if (typeof options?.timeout !== "number") throw new Error(`a git read waits for ever: git ${args.join(" ")}`);
      return CUT_RESULT;
    },
  });
  return { exec: hung, limits };
}

const handlersOver = (world, exec) =>
  createHandlers({
    portsOf: () => ({ account: world.env.home, home: world.env.home, exec, now: () => world.env.clock.now, script: "/p/scripts/calmer.mjs", masker }),
    runHook,
    stamps: { pre() {}, doctor() {}, post() {}, failed() {} },
    maskHost: { run: async () => ({}), abandon() {} },
    escapeReason: (text) => text,
    fallback: () => ({ block: true, reason: "fallback" }),
    now: () => world.env.clock.now,
  });

for (const { client, session } of CLIENTS) {
  test(`a push whose push url read hangs is cut at the git read limit and fails closed on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const hang = hangingPushUrl(world.env.exec);
    await assert.rejects(judge(world, client, PUSH_COMMAND, { ports: { exec: hang.exec } }), (error) => error instanceof GitReadCut && /ran out of time/.test(error.message));
    assert.ok(hang.limits.length > 0);
    assert.deepEqual([...new Set(hang.limits)], [GIT_READ_LIMIT_MS]);
  });

  test(`every git and gh read that a judged call makes carries a time limit on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const counted = countingExec(world.env.exec);
    for (const command of CALLS) await judge(world, client, command, { ports: { exec: counted.exec } }).catch((error) => assert.ok(error instanceof GitReadCut, error.message));
    const reads = counted.calls.filter(({ tool }) => READ_TOOLS.includes(tool));
    assert.ok(reads.length > 0);
    for (const { tool, args, options } of reads) assert.ok(Number.isFinite(options?.timeout) && options.timeout > 0, `${tool} ${args.join(" ")}`);
  });
}

test("a push whose push url read hangs is cut at the git read limit and blocks the call on OMP", async (t) => {
  const world = await hookWorld(t);
  const hang = hangingPushUrl(world.env.exec);
  const answer = await handlersOver(world, hang.exec).toolCall(bashCall(PUSH_COMMAND), fakeCtx({ cwd: world.worktree }));
  assert.deepEqual(answer, { block: true, reason: BROKEN_REASON });
  assert.ok(hang.limits.length > 0);
  assert.deepEqual([...new Set(hang.limits)], [GIT_READ_LIMIT_MS]);
});

test("every git and gh read that a judged call makes carries a time limit on OMP", async (t) => {
  const world = await hookWorld(t);
  const counted = countingExec(world.env.exec);
  const handlers = handlersOver(world, counted.exec);
  for (const command of CALLS) await handlers.toolCall(bashCall(command), fakeCtx({ cwd: world.worktree }));
  const reads = counted.calls.filter(({ tool }) => READ_TOOLS.includes(tool));
  assert.ok(reads.length > 0);
  for (const { tool, args, options } of reads) assert.ok(Number.isFinite(options?.timeout) && options.timeout > 0, `${tool} ${args.join(" ")}`);
});
