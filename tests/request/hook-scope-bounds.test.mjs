import assert from "node:assert/strict";
import { test } from "node:test";
import { providerPortsOf } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-providers.mjs";
import { productionTransport } from "../../plugins/calmer/skills/calmer/scripts/bootstrap/production-ports.mjs";
import { RateLimited } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { createScopeFacts } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/scope-facts.mjs";
import { createClock } from "./lib/clock.mjs";
import { tmpDir } from "./lib/paths.mjs";

const HOOK_LIMIT_MS = 30_000;
const IDENTITY = Object.freeze({ host: "github.com", owner: "o", repo: "r" });
const HEADERS = (headers) => Object.entries(headers).map(([key, value]) => `${key}: ${value}\r\n`).join("");
const http = (status, headers, body) => `HTTP/2.0 ${status} Status\r\n${HEADERS(headers)}\r\n${JSON.stringify(body)}`;
const reply = (stdout) => ({ status: 0, signal: null, stdout, stderr: "", error: null });
const ISSUE = { data: { repository: { issueOrPullRequest: { __typename: "Issue" } }, viewer: { login: "octocat" } } };

function spyExec(graphqlReply) {
  const calls = [];
  return {
    calls,
    run(tool, args, options = {}) {
      calls.push({ tool, args, options });
      return args.includes("user") ? reply("octocat\n") : graphqlReply();
    },
  };
}

function memoryScheduler(clock) {
  return () => createScheduler({ openStore: async () => createMemoryKv(), path: "/memory/ratelimit.sqlite", now: clock.now, sleep: clock.sleep, random: () => 0.5 });
}

const scopeFactsOver = (exec, clock, options = {}) => createScopeFacts({
  transport: productionTransport({ home: "/home", host: "github.com", exec, makeScheduler: memoryScheduler(clock), ...options }),
  identity: IDENTITY,
});

test("RL-3: with a hook budget the login read and the scope read together never get a spawn limit above 30 s", async () => {
  const exec = spyExec(() => reply(http(200, {}, ISSUE)));
  const facts = await scopeFactsOver(exec, createClock(), { budgetMs: HOOK_LIMIT_MS })({ repo: "o/r", number: 5 });
  assert.deepEqual(facts, { kind: "issue" });
  assert.equal(exec.calls.length, 2);
  for (const { args, options } of exec.calls) assert.ok(options.timeout <= HOOK_LIMIT_MS, `${args.join(" ")} ran under ${options.timeout} ms`);
});

test("RL-3: the hook path passes its budget on, so no spawn of the scope read runs longer than 30 s", async (t) => {
  const exec = spyExec(() => reply(http(200, {}, ISSUE)));
  const ports = await providerPortsOf({ ports: { exec, home: tmpDir(t) }, state: { identity: IDENTITY, effective: {} }, env: {} });
  assert.deepEqual(await ports.scopeFacts({ repo: "o/r", number: 5 }), { kind: "issue" });
  assert.ok(exec.calls.length >= 2);
  for (const { args, options } of exec.calls) assert.ok(options.timeout <= HOOK_LIMIT_MS, `${args.join(" ")} ran under ${options.timeout} ms`);
});

test("RL-4: the scope read over a gate five minutes away gives up within 30 s of sleep and never sends again", async () => {
  const clock = createClock();
  const exec = spyExec(() => reply(http(429, { "retry-after": "300" }, { message: "You have exceeded a secondary rate limit." })));
  const raised = [];
  const transport = productionTransport({ home: "/home", host: "github.com", exec, makeScheduler: memoryScheduler(clock) });
  const watched = { graphql: (...args) => transport.graphql(...args).catch((error) => { raised.push(error); throw error; }), rest: transport.rest };
  const facts = await createScopeFacts({ transport: watched, identity: IDENTITY })({ repo: "o/r", number: 5 });
  assert.equal(facts, null);
  assert.equal(raised.length, 1);
  assert.ok(raised[0] instanceof RateLimited, String(raised[0]));
  assert.ok(clock.slept() <= HOOK_LIMIT_MS, `the scope read slept ${clock.slept()} ms`);
  assert.equal(exec.calls.filter(({ args }) => !args.includes("user")).length, 1);
});

const HOOK_DEADLINE_MS = 40_000;
const SPAWN_LIMIT_CASES = [
  ["no time has passed", 0, 30_000],
  ["35 s have passed", 35_000, 4_000],
];

for (const [name, elapsedMs, expectedMs] of SPAWN_LIMIT_CASES) {
  test(`RL-3: the spawn limit of the scope read follows the time left to the hook deadline and never passes 30 s (${name})`, async (t) => {
    const exec = spyExec(() => reply(http(200, {}, ISSUE)));
    const startedAt = 1_000_000;
    const now = () => startedAt + elapsedMs;
    const ports = await providerPortsOf({ ports: { exec, home: tmpDir(t), startedAt, deadlineMs: HOOK_DEADLINE_MS, now }, state: { identity: IDENTITY, effective: {} }, env: {} });
    assert.deepEqual(await ports.scopeFacts({ repo: "o/r", number: 5 }), { kind: "issue" });
    const limits = exec.calls.map(({ options }) => options.timeout);
    assert.ok(limits.length >= 2, "the login and the scope read both ran");
    for (const limit of limits) assert.ok(limit <= expectedMs && limit > 0, `${limit} ms is not within ${expectedMs} ms`);
  });
}
