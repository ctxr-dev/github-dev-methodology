import assert from "node:assert/strict";
import { test } from "node:test";
import { run as runWork } from "../../plugins/calmer/skills/calmer/scripts/commands/work.mjs";
import { makeEnv, SESSION_A } from "./lib/env.mjs";

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };

const READY_BODY = [
  "## Why",
  "The login form drops the session cookie after a redirect, so users must sign in twice.",
  "",
  "## Action items",
  "- Keep the cookie across the redirect.",
  "",
  "## Acceptance",
  "- WHEN a user signs in THEN the response status is 200 -> `ok`",
  "- UNCHANGED: the logout flow stays green",
  "",
  "## Implementation pointers",
  "`src/login.mjs` sets the cookie. Prefer the existing helper. Out of scope: the signup page. Stop and ask when a schema change is needed.",
  "",
  "## Test plan",
  "`node --test tests/login.test.mjs` passes on the default branch.",
].join("\n");

function scene(t, { mode, body, kind = "feature" }) {
  const env = makeEnv(t);
  const calls = { claim: 0 };
  const settings = { "worktrees.copy_list": [], "readiness.mode": mode };
  const extra = {
    config: (key) => settings[key],
    issues: { get: async (number) => ({ number, title: "Keep the session cookie", body, labels: [], kind }) },
    claims: { claim: async () => { calls.claim += 1; return null; } },
  };
  const ctx = { output, runtime: env.runtime(SESSION_A, extra) };
  return { env, calls, ctx, leases: () => env.kit().chains.summary(env.kit().repository.identity).length };
}

test("block mode refuses a low-scoring issue before any claim or lease", async (t) => {
  const { calls, ctx, leases } = scene(t, { mode: "block", body: "just fix it" });
  const refused = await runWork(["7", "--branch", "fix/7-it"], ctx);
  assert.equal(refused.exit, 3);
  assert.match(refused.lines.join("\n"), /readiness \d+\/10, 8 needed with both gates met/);
  assert.match(refused.lines.join("\n"), /point 1: write 1 to 3 sentences under ## Why/);
  assert.equal(calls.claim, 0);
  assert.equal(leases(), 0);
});

test("block mode starts an issue that meets the pass mark", async (t) => {
  const { calls, ctx, leases } = scene(t, { mode: "block", body: READY_BODY });
  const started = await runWork(["7", "--branch", "fix/7-it"], ctx);
  assert.equal(started.exit, 0, started.lines?.join("\n"));
  assert.equal(calls.claim, 1);
  assert.equal(leases(), 1);
});

test("warn mode, the default, starts a low-scoring issue", async (t) => {
  const { ctx, leases } = scene(t, { mode: undefined, body: "just fix it" });
  assert.equal((await runWork(["7", "--branch", "fix/7-it"], ctx)).exit, 0);
  assert.equal(leases(), 1);
});

test("ask mode stops for the user and --confirm starts anyway", async (t) => {
  const { ctx, leases } = scene(t, { mode: "ask", body: "just fix it" });
  const asked = await runWork(["7", "--branch", "fix/7-it"], ctx);
  assert.equal(asked.exit, 4);
  assert.match(asked.lines.join("\n"), /ask the user: check this task strictly, or only warn/);
  assert.match(asked.lines.join("\n"), /calmer work 7 --confirm/);
  assert.equal(leases(), 0);
  assert.equal((await runWork(["7", "--branch", "fix/7-it", "--confirm"], ctx)).exit, 0);
  assert.equal(leases(), 1);
});

test("an epic is not scored at the start", async (t) => {
  const { ctx } = scene(t, { mode: "block", body: "x", kind: "epic" });
  assert.equal((await runWork(["7", "--branch", "fix/7-it"], ctx)).exit, 0);
});
