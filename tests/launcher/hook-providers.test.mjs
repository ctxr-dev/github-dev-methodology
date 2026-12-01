import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { productionRegistry } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { DEFAULT_DEADLINE_MS, runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { DEADLINE_MARGIN_MS, scopeBudgetMs } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-providers.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { BOT_PULL, IDENTITY, homeWithMerge, recordingHost } from "./lib/scoped-home.mjs";

const MERGE = "gh pr merge 5 --squash --match-head-commit abc1234def";

async function preToolUse(t, { merge = "scoped", command = MERGE, providers, identity = IDENTITY, hosts = null, over = {} }) {
  const home = await homeWithMerge(tmpDir(t, "hook-providers-"), merge, { identity, hosts });
  const ports = { account: home, home, identity, providers, now: Date.now, script: "/p/scripts/calmer.mjs", ...over };
  return runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command }, cwd: home }, env: {}, ports });
}

test("a scoped merge of a dependabot pull request is allowed by the scope facts of the host provider, created once with one lazy transport", async (t) => {
  const host = recordingHost(BOT_PULL);
  const answer = await preToolUse(t, { providers: [host.entry] });
  assert.equal(answer.d, "allow");
  assert.equal(host.created.length, 1);
  assert.deepEqual(host.created[0].identity, IDENTITY);
  assert.equal(typeof host.created[0].transport.graphql, "function");
  assert.equal(typeof host.created[0].transport.rest, "function");
  assert.equal(host.reads.length, 1);
  assert.deepEqual([host.reads[0].repo, host.reads[0].number], [null, 5]);
  assert.ok(host.reads[0].maxWaitMs > 0 && host.reads[0].maxWaitMs < DEFAULT_DEADLINE_MS, "the read must end before the hook deadline");
});

test("the scope read gets the time left before the hook deadline minus a margin, never below zero", () => {
  const clock = (at) => ({ startedAt: 1000, deadlineMs: 3000, now: () => at });
  assert.equal(scopeBudgetMs(clock(1000)), 3000 - DEADLINE_MARGIN_MS);
  assert.equal(scopeBudgetMs(clock(1900)), 2100 - DEADLINE_MARGIN_MS);
  assert.equal(scopeBudgetMs(clock(3900)), 0);
  assert.equal(scopeBudgetMs({ deadlineMs: 3000, now: Date.now }), null);
  assert.equal(scopeBudgetMs({ startedAt: 1000, now: Date.now }), null);
  assert.equal(scopeBudgetMs({ startedAt: 1000, deadlineMs: 3000 }), null);
});

test("a hook that started late in its deadline hands the scope read a short budget", async (t) => {
  const late = recordingHost(BOT_PULL);
  assert.equal((await preToolUse(t, { providers: [late.entry], over: { startedAt: Date.now() - 1700 } })).d, "allow");
  const budget = late.reads[0].maxWaitMs;
  assert.ok(budget <= DEFAULT_DEADLINE_MS - 1700 - DEADLINE_MARGIN_MS && budget > 0, `budget ${budget}`);
});

test("a slow scope read is dropped when the hook has no time left, and the same read is kept with time to spare", async (t) => {
  const slow = () => ({ scopeFacts: async () => (await sleep(60), BOT_PULL) });
  const patient = recordingHost(null, { create: slow });
  assert.equal((await preToolUse(t, { providers: [patient.entry] })).d, "allow");
  const spent = recordingHost(null, { create: slow });
  assert.equal((await preToolUse(t, { providers: [spent.entry], over: { startedAt: Date.now() - 2900 } })).d, "ask");
});

test("scope facts that do not hold, or a repo on a host that no provider lists, make a scoped merge ask", async (t) => {
  const stranger = recordingHost({ ...BOT_PULL, author: "alice" });
  assert.equal((await preToolUse(t, { providers: [stranger.entry] })).d, "ask");
  const unlisted = recordingHost(BOT_PULL);
  const answer = await preToolUse(t, { providers: [unlisted.entry], identity: { host: "git.example.com", owner: "o", repo: "r" } });
  assert.equal(answer.d, "ask");
  assert.equal(unlisted.created.length, 0);
});

test("a host that the configuration lists for the GitHub provider gets its scope facts", async (t) => {
  const listed = recordingHost(BOT_PULL);
  const identity = { host: "git.example.com", owner: "o", repo: "r" };
  const answer = await preToolUse(t, { providers: [listed.entry], identity, hosts: ["git.example.com"] });
  assert.equal(answer.d, "allow");
  assert.deepEqual(listed.created.map((options) => options.identity.host), ["git.example.com"]);
});

test("a failed or empty scope read makes a scoped merge ask", async (t) => {
  assert.equal((await preToolUse(t, { providers: [recordingHost(null).entry] })).d, "ask");
  const failing = recordingHost(null, { create: () => ({ scopeFacts: async () => { throw new Error("the host is down"); } }) });
  assert.equal((await preToolUse(t, { providers: [failing.entry] })).d, "ask");
});

test("the hook builds no provider for a call that no scoped lock judges", async (t) => {
  const host = recordingHost(BOT_PULL);
  assert.equal((await preToolUse(t, { providers: [host.entry], command: "ls" })).d, "allow");
  assert.equal((await preToolUse(t, { merge: "ask", providers: [host.entry] })).d, "ask");
  assert.equal(host.created.length, 0);
});

test("the guard patterns come from the registry that the hook is given", async (t) => {
  const registry = await productionRegistry();
  assert.equal((await preToolUse(t, { merge: "ask", providers: registry })).d, "ask");
  assert.equal((await preToolUse(t, { merge: "ask", providers: [recordingHost(null, { guardPatterns: () => [] }).entry] })).d, "allow");
});

test("without a given registry the hook uses the production registry and its guard patterns", async (t) => {
  assert.equal((await preToolUse(t, { merge: "ask" })).d, "ask");
});
