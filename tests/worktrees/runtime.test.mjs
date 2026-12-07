import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { keyOf } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/command.mjs";
import { NO_HOME_MESSAGE, SESSION_VARIABLES, runtimeOf, sessionFromEnvironment } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";

const fakeExec = (ancestor = null) => ({ run: () => ({ status: 1, stdout: "", stderr: "" }), clientAncestor: () => ancestor });

function account(t) {
  const base = tmpDir(t, "rt-");
  const home = join(base, "home");
  writeFiles(base, { "account/.calmer.configured": `${home}\n` });
  return { home, accountHome: join(base, "account") };
}

test("each client names its session in its own variable and a plain terminal gets a terminal id", () => {
  assert.deepEqual(SESSION_VARIABLES.map((item) => [item.client, item.name]), [["claude", "CLAUDE_CODE_SESSION_ID"], ["codex", "CODEX_THREAD_ID"], ["omp", "PI_SESSION_ID"]]);
  assert.deepEqual(sessionFromEnvironment({ env: { CLAUDE_CODE_SESSION_ID: "c-1" } }), { client: "claude", id: "c-1", agentKind: "main", parentId: null });
  assert.deepEqual(sessionFromEnvironment({ env: { CODEX_THREAD_ID: "x-1" } }).client, "codex");
  assert.deepEqual(sessionFromEnvironment({ env: { PI_SESSION_ID: "o-1" } }).client, "omp");
  assert.deepEqual(sessionFromEnvironment({ env: {}, ppid: 4242 }), { client: "unknown", id: "terminal-4242", agentKind: "main", parentId: null });
  assert.equal(sessionFromEnvironment({ env: { CLAUDE_CODE_SESSION_ID: "" } , ppid: 7 }).id, "terminal-7");
});

test("when several clients leave a variable the nearest client ancestor wins", () => {
  const env = { CLAUDE_CODE_SESSION_ID: "c-1", PI_SESSION_ID: "o-1" };
  assert.equal(sessionFromEnvironment({ env, ancestor: () => "omp" }).id, "o-1");
  assert.equal(sessionFromEnvironment({ env, ancestor: () => "claude" }).id, "c-1");
  assert.equal(sessionFromEnvironment({ env, ancestor: () => "unknown" }).client, "claude");
});

test("an injected runtime wins and nothing else is built", () => {
  const runtime = { marker: true };
  assert.equal(runtimeOf({ runtime, accountHome: "/nowhere" }).runtime, runtime);
});

test("an account with no sentinel has no home and the failure is a usage failure", (t) => {
  const found = runtimeOf({ accountHome: tmpDir(t, "rt-none-") });
  assert.deepEqual([found.runtime, found.failure.exit, found.failure.lines], [undefined, 2, [NO_HOME_MESSAGE]]);
});

test("the home comes from the account sentinel and the other fields from the bootstrap context", (t) => {
  const { home, accountHome } = account(t);
  const exec = fakeExec("codex");
  const { runtime } = runtimeOf({ accountHome, cwd: "/work/repo", exec, atomic: { marker: "atomic" }, env: { CODEX_THREAD_ID: "x-9" }, now: 1234, login: "dev", keyPattern: "[A-Z]+-\\d+", config: { "worktrees.copy_list": [".env"] } });
  assert.deepEqual([runtime.home, runtime.cwd, runtime.accountHome, runtime.exec, runtime.atomic.marker], [home, "/work/repo", accountHome, exec, "atomic"]);
  assert.deepEqual([runtime.session.client, runtime.session.id, runtime.now(), runtime.login, runtime.keyPattern], ["codex", "x-9", 1234, "dev", "[A-Z]+-\\d+"]);
  assert.deepEqual(runtime.config("worktrees.copy_list"), [".env"]);
});

test("a given session, a clock function and a config function replace the detected ones", (t) => {
  const { accountHome } = account(t);
  const base = { accountHome, exec: fakeExec(), atomic: {}, env: { PI_SESSION_ID: "o-1" } };
  assert.deepEqual(runtimeOf({ ...base, session: { client: "claude", id: "s-1", agentKind: "subagent", parentId: "root" } }).runtime.session, { client: "claude", id: "s-1", agentKind: "subagent", parentId: "root" });
  assert.deepEqual(runtimeOf({ ...base, session: "plain-id" }).runtime.session, { client: "unknown", id: "plain-id", agentKind: "main", parentId: null });
  assert.equal(runtimeOf({ ...base, session: null }).runtime.session.id, "o-1");
  assert.equal(runtimeOf({ ...base, now: () => 99 }).runtime.now(), 99);
  assert.equal(typeof runtimeOf(base).runtime.now(), "number");
  assert.deepEqual(runtimeOf({ ...base, config: (key) => `value of ${key}` }).runtime.config("a.b"), "value of a.b");
});

test("the client session is the one a client or a caller gave, and none for a plain terminal that still holds leases under a terminal id", (t) => {
  const { accountHome } = account(t);
  const base = { accountHome, exec: fakeExec(), atomic: {} };
  const plain = runtimeOf({ ...base, env: {} }).runtime;
  assert.equal(plain.clientSession, null);
  assert.match(plain.session.id, /^terminal-\d+$/);
  assert.deepEqual(runtimeOf({ ...base, env: { CLAUDE_CODE_SESSION_ID: "c-1" } }).runtime.clientSession, { client: "claude", id: "c-1", agentKind: "main", parentId: null });
  assert.deepEqual(runtimeOf({ ...base, env: {}, session: "plain-id" }).runtime.clientSession, { client: "unknown", id: "plain-id", agentKind: "main", parentId: null });
  assert.equal(runtimeOf({ ...base, env: {}, session: null }).runtime.clientSession, null);
});

test("a work key is checked with the pattern of the context before anything is opened", () => {
  assert.equal(keyOf("ABC-12", {}).key, "ABC-12");
  assert.equal(keyOf("abc-12", {}).key, "ABC-12");
  assert.equal(keyOf("#34", {}).key, "34");
  assert.equal(keyOf("nope", {}).failure.exit, 2);
  assert.equal(keyOf("ABC-12", { keyPattern: "[0-9]+" }).failure.exit, 2);
  assert.equal(keyOf("77", { runtime: { keyPattern: "[0-9]+" } }).key, "77");
  assert.equal(keyOf(undefined, {}).failure.exit, 2);
});

test("the tracker claim is made as a human only when the context detected no client", async () => {
  const seen = [];
  const store = { claim: async (number, options) => { seen.push([number, options.actor]); return { ok: true, lines: [] }; } };
  for (const client of [null, { id: "claude" }, undefined]) {
    const { runtime } = runtimeOf({ accountHome: "/nowhere", home: "/tmp/calmer-actor-home", exec: fakeExec(), atomic: {}, client, profile: "solo", workItems: store });
    await runtime.claims.claim(7);
  }
  assert.deepEqual(seen, [[7, "human"], [7, "agent"], [7, "agent"]]);
});

test("a branches-only profile has no claim to make", async () => {
  const store = { claim: async () => assert.fail("the tracker must not be called") };
  const { runtime } = runtimeOf({ home: "/tmp/calmer-actor-home", exec: fakeExec(), atomic: {}, client: null, profile: "branches-only", workItems: store });
  assert.equal(await runtime.claims.claim(7), null);
});
