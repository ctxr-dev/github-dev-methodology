import assert from "node:assert/strict";
import { test } from "node:test";
import { productionRegistry } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { SCOPE_WAIT_MS } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-facts.mjs";
import { DEFAULT_DEADLINE_MS, runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { DEADLINE_MARGIN_MS, driftMembersOf, scopeBudgetMs } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-providers.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { BOT_PULL, IDENTITY, homeWithMerge, recordingHost } from "./lib/scoped-home.mjs";

const MERGE = "gh pr merge 5 --squash --match-head-commit abc1234def";
const FROZEN_NOW = Date.now();
const afterMs = (elapsedMs) => ({ now: () => FROZEN_NOW, startedAt: FROZEN_NOW - elapsedMs });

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

test("a scope read waits at most its own cap, and the time left before the hook deadline minus a margin when that is less", async (t) => {
  const fresh = recordingHost(BOT_PULL);
  assert.equal((await preToolUse(t, { providers: [fresh.entry], over: afterMs(0) })).d, "allow");
  assert.equal(fresh.reads[0].maxWaitMs, SCOPE_WAIT_MS);
  const late = recordingHost(BOT_PULL);
  const elapsed = DEFAULT_DEADLINE_MS - SCOPE_WAIT_MS + 4000;
  assert.equal((await preToolUse(t, { providers: [late.entry], over: afterMs(elapsed) })).d, "allow");
  assert.equal(late.reads[0].maxWaitMs, DEFAULT_DEADLINE_MS - elapsed - DEADLINE_MARGIN_MS);
});

test("the scope budget is the time left before the hook deadline minus a margin, never below zero", () => {
  const clock = (elapsedMs) => ({ startedAt: 1000, deadlineMs: DEFAULT_DEADLINE_MS, now: () => 1000 + elapsedMs });
  assert.equal(scopeBudgetMs(clock(0)), DEFAULT_DEADLINE_MS - DEADLINE_MARGIN_MS);
  assert.equal(scopeBudgetMs(clock(12_000)), DEFAULT_DEADLINE_MS - 12_000 - DEADLINE_MARGIN_MS);
  assert.equal(scopeBudgetMs(clock(DEFAULT_DEADLINE_MS - DEADLINE_MARGIN_MS)), 0);
  assert.equal(scopeBudgetMs(clock(DEFAULT_DEADLINE_MS + 900)), 0);
  assert.equal(scopeBudgetMs({ deadlineMs: DEFAULT_DEADLINE_MS, now: Date.now }), null);
  assert.equal(scopeBudgetMs({ startedAt: 1000, now: Date.now }), null);
  assert.equal(scopeBudgetMs({ startedAt: 1000, deadlineMs: DEFAULT_DEADLINE_MS }), null);
});

test("a scope read that is still unanswered when the hook has no time left is dropped, and the same read is kept with time to spare", async (t) => {
  const pending = (answerAtStart) => {
    let answer;
    const budgets = [];
    const gate = new Promise((resolve) => { answer = () => resolve(BOT_PULL); });
    const host = recordingHost(null, { create: () => ({ scopeFacts: (target) => { budgets.push(target.maxWaitMs); if (answerAtStart) answer(); return gate; } }) });
    return { host, budgets, answer };
  };
  const patient = pending(true);
  assert.equal((await preToolUse(t, { providers: [patient.host.entry], over: afterMs(0) })).d, "allow");
  assert.deepEqual(patient.budgets, [SCOPE_WAIT_MS]);
  const spent = pending(false);
  assert.equal((await preToolUse(t, { providers: [spent.host.entry], over: afterMs(DEFAULT_DEADLINE_MS) })).d, "ask");
  assert.deepEqual(spent.budgets, [0]);
  spent.answer();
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

test("a project on branches-only gets the lock rows of its provider and none of its probes, and one on GitHub gets both", async () => {
  const row = { id: "fake.rest" };
  const host = recordingHost(BOT_PULL, { create: () => ({ contracts: () => [row], probes: () => [{ row, run: async () => ({ status: "ok" }) }] }) });
  const membersOf = (profile) => driftMembersOf({ ports: { home: "/h", providers: [host.entry] }, state: { identity: IDENTITY, effective: {}, profile }, env: {}, exec: undefined });
  const branchesOnly = await membersOf("branches-only");
  assert.deepEqual(branchesOnly.contracts, [row]);
  assert.deepEqual(branchesOnly.probes, []);
  const onGithub = await membersOf("github");
  assert.deepEqual(onGithub.contracts, [row]);
  assert.deepEqual(onGithub.probes.map((found) => found.row.id), ["fake.rest"]);
});
