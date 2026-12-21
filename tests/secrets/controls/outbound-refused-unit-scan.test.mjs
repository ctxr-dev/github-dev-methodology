import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SESSION_A, hookWorld, judge, judgePayload, payloadOf } from "../../launcher/lib/hook-world.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { ompSendWorld } from "./omp-send-world.mjs";

const MIB = 1024 * 1024;
const FORMS = (body) => [`gh issue comment 5 -b ${body}`, `gh pr review 7 --approve -b ${body}`, `gh pr create -t t -b ${body}`, `gh pr close 7 -c ${body}`, `gh pr merge 7 --body ${body}`];
const ruleOf = (answer) => /^([a-z0-9-]+):/.exec(answer.r ?? "")?.[1] ?? null;
const terminalClaude = (world, command, mode) => judgePayload(world, "claude", { ...payloadOf("claude", command, { cwd: world.worktree, session: SESSION_A }), permission_mode: mode });

test("a token in a comment body is denied as a secret where a lock cannot ask: Claude acceptEdits and bypass, Codex", async (t) => {
  const world = await hookWorld(t);
  for (const command of FORMS(SEED)) {
    for (const mode of ["acceptEdits", "bypassPermissions"]) {
      const answer = await terminalClaude(world, command, mode);
      assert.equal(answer.d, "deny", `${mode}: ${command}: ${answer.r}`);
      assert.equal(ruleOf(answer), "send-secret", `${mode}: ${command}: ${answer.r}`);
      assert.ok(!String(answer.r).includes(SEED), command);
    }
    const codex = await judge(world, "codex", command);
    assert.equal(codex.d, "deny", `codex: ${command}`);
    assert.equal(ruleOf(codex), "send-secret", `codex: ${command}: ${codex.r}`);
  }
});

test("a token in a comment body is blocked as a secret on OMP without a screen", async (t) => {
  const { call } = await ompSendWorld(t);
  for (const command of FORMS(SEED)) {
    const verdict = await call(command);
    assert.equal(verdict?.block, true, command);
    assert.match(String(verdict.reason), /^send-secret:/, command);
    assert.ok(!String(verdict.reason).includes(SEED), command);
  }
});

test("a body file over the cap gets the too-large reason where a lock cannot ask", async (t) => {
  const world = await hookWorld(t);
  const { call, work } = await ompSendWorld(t);
  const command = "gh issue comment 5 -F big.txt";
  for (const dir of [world.worktree, work]) writeFileSync(join(dir, "big.txt"), "x".repeat(5 * MIB));
  const claude = await terminalClaude(world, command, "acceptEdits");
  const codex = await judge(world, "codex", command);
  for (const answer of [claude, codex]) {
    assert.equal(answer.d, "deny");
    assert.equal(ruleOf(answer), "send-secret");
    assert.match(String(answer.r), /too large/i);
  }
  const verdict = await call(command);
  assert.equal(verdict?.block, true);
  assert.match(String(verdict.reason), /^send-secret:.*too large/i);
});

test("a clean comment body keeps the lock reason where a lock cannot ask", async (t) => {
  const world = await hookWorld(t);
  const { call } = await ompSendWorld(t);
  for (const command of FORMS("hello")) {
    const answers = [await terminalClaude(world, command, "acceptEdits"), await judge(world, "codex", command)];
    for (const answer of answers) assert.ok(!String(ruleOf(answer)).startsWith("send-"), `${command}: ${answer.r}`);
    assert.ok(!/^send-/.test(String((await call(command))?.reason ?? "")), command);
  }
});
