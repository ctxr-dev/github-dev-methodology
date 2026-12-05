import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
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
  const briefOf = (text) => {
    const path = join(env.base, "brief.md");
    writeFileSync(path, text);
    return path;
  };
  return { env, calls, ctx, briefOf, leases: () => env.kit().chains.summary(env.kit().repository.identity).length };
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

test("block mode starts an issue that meets the pass mark and prints no readiness line", async (t) => {
  const { calls, ctx, leases } = scene(t, { mode: "block", body: READY_BODY });
  const started = await runWork(["7", "--branch", "fix/7-it"], ctx);
  assert.equal(started.exit, 0, started.lines?.join("\n"));
  assert.equal(started.lines.some((line) => line.startsWith("readiness")), false);
  assert.equal(calls.claim, 1);
  assert.equal(leases(), 1);
});

test("warn mode, the default, starts a low-scoring issue and lists the failing points before the lease", async (t) => {
  const { ctx, leases } = scene(t, { mode: undefined, body: "just fix it" });
  const started = await runWork(["7", "--branch", "fix/7-it"], ctx);
  assert.equal(started.exit, 0, started.lines?.join("\n"));
  const text = started.lines.join("\n");
  assert.match(text, /readiness \d+\/10, 8 needed with both gates met/);
  assert.match(text, /point 1: write 1 to 3 sentences under ## Why/);
  assert.ok(started.lines.findIndex((line) => line.startsWith("readiness")) < started.lines.findIndex((line) => line.startsWith("lease:")));
  assert.equal(leases(), 1);
});

test("ask mode stops for the user and --confirm starts anyway with the points listed", async (t) => {
  const { ctx, leases } = scene(t, { mode: "ask", body: "just fix it" });
  const asked = await runWork(["7", "--branch", "fix/7-it"], ctx);
  assert.equal(asked.exit, 4);
  assert.match(asked.lines.join("\n"), /ask the user: check this task strictly, or only warn/);
  assert.match(asked.lines.join("\n"), /calmer work 7 --confirm/);
  assert.equal(leases(), 0);
  const confirmed = await runWork(["7", "--branch", "fix/7-it", "--confirm"], ctx);
  assert.equal(confirmed.exit, 0, confirmed.lines?.join("\n"));
  assert.match(confirmed.lines.join("\n"), /point 1: write 1 to 3 sentences under ## Why/);
  assert.doesNotMatch(confirmed.lines.join("\n"), /ask the user/);
  assert.equal(leases(), 1);
});

test("an epic is not scored at the start", async (t) => {
  const { ctx } = scene(t, { mode: "block", body: "x", kind: "epic" });
  assert.equal((await runWork(["7", "--branch", "fix/7-it"], ctx)).exit, 0);
});

test("block mode scores a --brief-file start and refuses a weak brief before any lease", async (t) => {
  const { calls, ctx, briefOf, leases } = scene(t, { mode: "block", body: READY_BODY });
  const refused = await runWork(["7", "--branch", "fix/7-it", "--brief-file", briefOf("just fix it")], ctx);
  assert.equal(refused.exit, 3);
  assert.match(refused.lines.join("\n"), /readiness \d+\/10, 8 needed with both gates met/);
  assert.equal(calls.claim, 0);
  assert.equal(leases(), 0);
});

test("block mode starts a --brief-file start whose brief meets the pass mark", async (t) => {
  const { ctx, briefOf, leases } = scene(t, { mode: "block", body: "just fix it" });
  const started = await runWork(["7", "--branch", "fix/7-it", "--brief-file", briefOf(READY_BODY)], ctx);
  assert.equal(started.exit, 0, started.lines?.join("\n"));
  assert.equal(leases(), 1);
});

test("warn mode leaves a weak brief to the context pack and starts", async (t) => {
  const { ctx, briefOf, leases } = scene(t, { mode: "warn", body: READY_BODY });
  const started = await runWork(["7", "--branch", "fix/7-it", "--brief-file", briefOf("just fix it")], ctx);
  assert.equal(started.exit, 0, started.lines?.join("\n"));
  assert.equal(started.lines.some((line) => line.startsWith("readiness")), false);
  assert.equal(leases(), 1);
});

const BRIEF_CAP = 64 * 1024;
const paddedTo = (bytes) => `${READY_BODY}${"\n".repeat(bytes - Buffer.byteLength(READY_BODY))}`;

test("block mode refuses a brief file one byte over 64 KB with the too-long point and starts nothing", async (t) => {
  const { calls, ctx, briefOf, leases } = scene(t, { mode: "block", body: READY_BODY });
  const refused = await runWork(["7", "--branch", "fix/7-it", "--brief-file", briefOf(paddedTo(BRIEF_CAP + 1))], ctx);
  assert.equal(refused.exit, 3);
  assert.match(refused.lines.join("\n"), /longer than 64 KB, so it was not read: shorten it/);
  assert.equal(calls.claim, 0);
  assert.equal(leases(), 0);
});

test("block mode reads a brief file of exactly 64 KB in full and starts", async (t) => {
  const { ctx, briefOf, leases } = scene(t, { mode: "block", body: "just fix it" });
  const started = await runWork(["7", "--branch", "fix/7-it", "--brief-file", briefOf(paddedTo(BRIEF_CAP))], ctx);
  assert.equal(started.exit, 0, started.lines?.join("\n"));
  assert.equal(leases(), 1);
});
