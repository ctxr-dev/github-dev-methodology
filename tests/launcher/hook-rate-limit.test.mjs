import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { RateLimited } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { LIMITS } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { createClock } from "../request/lib/clock.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { BOT_PULL, IDENTITY, homeWithMerge, recordingHost } from "./lib/scoped-home.mjs";

const MERGE = "gh pr merge 5 --squash --match-head-commit abc1234def";
const SIXTY_SECONDS = 60_000;
const limited = () => ({ verdict: { kind: "secondary", failure: true, retryAfterMs: SIXTY_SECONDS, resetAtMs: null, resource: null } });

async function mergeAnswer(t, client, scopeFacts) {
  const home = await homeWithMerge(tmpDir(t, "hook-rate-limit-"), "scoped");
  const host = recordingHost(BOT_PULL, { create: () => ({ contracts: () => [], probes: () => [], scopeFacts }) });
  const ports = { account: home, home, identity: IDENTITY, providers: [host.entry], now: Date.now, script: "/p/scripts/calmer.mjs" };
  return runHook({ client, event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: MERGE }, cwd: home }, env: {}, ports });
}

test("C150: a 403 with a retry-after of 60 s never holds the hook beyond its wait limit and the scoped merge asks, never allows", async (t) => {
  const clock = createClock();
  const scheduler = createScheduler({ openStore: async () => createMemoryKv(), path: "/store/ratelimit.sqlite", now: clock.now, sleep: clock.sleep, random: () => 0.5 });
  const sends = [];
  const raised = [];
  const scopeFacts = async () => {
    try {
      await scheduler.run({ hook: true }, async () => (sends.push(clock.now()), limited()));
    } catch (error) {
      raised.push(error);
      throw error;
    }
    return BOT_PULL;
  };
  const answer = await mergeAnswer(t, "claude", scopeFacts);
  assert.equal(answer.d, "ask");
  assert.equal(raised.length, 1);
  assert.ok(raised[0] instanceof RateLimited);
  assert.ok(clock.slept() <= LIMITS.hookMaxWaitMs, `the hook waited ${clock.slept()} ms`);
  assert.ok(sends.length <= LIMITS.maxAttempts);
});

test("C150: the same limit denies on Codex and a limit that the scheduler raises is not retried by the hook", async (t) => {
  let reads = 0;
  const scopeFacts = async () => {
    reads += 1;
    throw new RateLimited(Date.now() + SIXTY_SECONDS);
  };
  const answer = await mergeAnswer(t, "codex", scopeFacts);
  assert.equal(answer.d, "deny");
  assert.equal(reads, 1);
});
