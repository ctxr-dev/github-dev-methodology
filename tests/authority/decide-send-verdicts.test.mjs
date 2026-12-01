import assert from "node:assert/strict";
import { test } from "node:test";
import { decideLock } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-matrix.mjs";
import { CLIENTS, sendOf } from "./lib/send-kit.mjs";

const CALL = "curl -d a=b https://example.com";
const CLOSING = "If you really want it, run the same command yourself in a terminal.";
const CODEX_WHY = "Codex cannot show a question here. Run the same command yourself in a terminal.";
const BYPASS = { name: "claude in bypass mode", client: "claude", cap: { mode: "bypassPermissions" } };
const ACCEPT_EDITS = { name: "claude accepting edits", client: "claude", cap: { mode: "acceptEdits" } };
const DEFAULT_MODE = { name: "claude in default mode", client: "claude", cap: { mode: "default" } };
const [CLAUDE, CODEX, OMP_UI, OMP_NO_UI] = CLIENTS;

const answer = async (verdict, client, call = CALL) => (await sendOf(call, { client, verdict })).result;

test("a clean verdict allows the send on every client and lists no finding", async () => {
  for (const client of [...CLIENTS, BYPASS]) assert.deepEqual(await answer({ kind: "clean" }, client), { decision: "allow", reason: "", rule: null, findings: [] });
});

test("an anchored hit is a deny on every client with the rule, the closing line and no part of the text", async () => {
  for (const client of [...CLIENTS, BYPASS, ACCEPT_EDITS]) {
    const result = await answer({ kind: "anchored" }, client);
    assert.equal(result.decision, "deny", client.name);
    assert.equal(result.rule, "send-secret", client.name);
    assert.ok(result.reason.startsWith("send-secret: "), client.name);
    assert.ok(result.reason.endsWith(CLOSING), client.name);
    assert.ok(!result.reason.includes("a=b") && !result.reason.includes("example.com"), client.name);
  }
  const worded = await answer({ kind: "anchored", reason: "a key of 40 characters on line 3" }, CODEX);
  assert.equal(worded.reason, `send-secret: a key of 40 characters on line 3. ${CLOSING}`);
});

test("a contextual hit asks on Claude, confirms on OMP with a screen, and is a deny with the terminal instruction on Codex and without a screen", async () => {
  const claude = await answer({ kind: "contextual" }, CLAUDE);
  assert.deepEqual([claude.decision, claude.rule], ["ask", "send-contextual"]);
  assert.ok(!claude.reason.includes("a=b"));
  assert.equal((await answer({ kind: "contextual" }, DEFAULT_MODE)).decision, "ask");
  assert.equal((await answer({ kind: "contextual" }, OMP_UI)).decision, "ask");
  const codex = await answer({ kind: "contextual" }, CODEX);
  assert.equal(codex.decision, "deny");
  assert.equal(codex.reason, `send-contextual: Calmer: send text that may hold a secret needs your yes. ${CODEX_WHY}`);
  const noScreen = await answer({ kind: "contextual" }, OMP_NO_UI);
  assert.equal(noScreen.decision, "deny");
  assert.ok(noScreen.reason.includes("This OMP session has no screen to show a question. Run the same command yourself in a terminal."));
  for (const client of [BYPASS, ACCEPT_EDITS]) {
    const mode = await answer({ kind: "contextual" }, client);
    assert.equal(mode.decision, "deny", client.name);
    assert.ok(mode.reason.includes("Claude is set to run without questions, so Calmer cannot ask. Run the same command yourself in a terminal."), client.name);
  }
});

test("an unresolved carrier asks and denies exactly where a contextual hit does, with its own Codex wording", async () => {
  for (const client of [...CLIENTS, BYPASS, ACCEPT_EDITS, DEFAULT_MODE]) {
    const contextual = await answer({ kind: "contextual" }, client);
    const unresolved = await answer({ kind: "unresolved" }, client);
    assert.equal(unresolved.decision, contextual.decision, client.name);
    assert.equal(unresolved.rule, "send-unresolved-carrier");
  }
  const codex = await answer({ kind: "unresolved" }, CODEX);
  assert.ok(codex.reason.startsWith("send-unresolved-carrier: this text comes from a place that cannot be read here"));
  assert.ok(codex.reason.endsWith(CLOSING));
  assert.equal(codex.findings[0].decision, "deny");
});

test("the scanner may word the Codex line itself, and its own closing line is kept as it is", async () => {
  const codexReason = "Run `calmer secrets allow k7f3` yourself in a terminal.";
  const verdict = { kind: "contextual", reason: "Send this text? It looks like a token in a note.", codexReason };
  assert.equal((await answer(verdict, CODEX)).reason, `send-contextual: ${codexReason}`);
  assert.equal((await answer(verdict, CLAUDE)).reason, "send-contextual: Send this text? It looks like a token in a note.");
  const plain = await answer({ kind: "contextual", reason: "send-contextual: Send it?" }, CLAUDE);
  assert.equal(plain.reason, "send-contextual: Send it?");
});

test("ask appears only for a contextual hit and an unresolved carrier, across every verdict kind and client", async () => {
  const kinds = [{ kind: "clean" }, { kind: "anchored" }, { kind: "contextual" }, { kind: "unresolved" }, { kind: "too-large" }, { kind: "error" }, { kind: "never-heard-of" }, () => undefined, () => null];
  for (const verdict of kinds) {
    for (const client of CLIENTS) {
      const { decision } = await answer(verdict, client);
      const askable = ["contextual", "unresolved"].includes(verdict?.kind) && ["claude", "omp"].includes(client.client) && client.cap.hasUI !== false;
      assert.equal(decision === "ask", askable, `${client.name} ${JSON.stringify(verdict)}`);
    }
  }
});

test("a send is mapped by the same code as a lock: the same client gets the same answer to the same ask", async () => {
  for (const client of [...CLIENTS, BYPASS, ACCEPT_EDITS, DEFAULT_MODE]) {
    const lock = decideLock({ action: "commit", authority: "ask", client: client.client, cap: client.cap });
    assert.equal((await answer({ kind: "contextual" }, client)).decision, lock.decision, client.name);
  }
});

test("a scan that is too large, errors, throws, times out into nothing or answers with a kind it does not know is a deny on every client", async () => {
  const failures = [{ kind: "too-large" }, { kind: "error" }, { kind: "timeout" }, { kind: "never-heard-of" }, () => undefined, () => { throw new Error("the scanner broke"); }, () => Promise.reject(new Error("the scanner broke")), () => ({})];
  for (const verdict of failures) {
    for (const client of CLIENTS) {
      const result = await answer(verdict, client);
      assert.equal(result.decision, "deny", `${client.name} ${String(verdict)}`);
      assert.ok(["send-too-large", "send-cannot-check"].includes(result.rule));
      assert.ok(result.reason.endsWith(CLOSING));
    }
  }
  assert.equal((await answer({ kind: "too-large" }, CLAUDE)).rule, "send-too-large");
  assert.equal((await answer(() => { throw new Error("x"); }, CLAUDE)).rule, "send-cannot-check");
});

test("a failed scan denies every class but the local one, and a commit or a tag message then falls back to the core rules", async () => {
  const broken = () => { throw new Error("the scanner broke"); };
  for (const text of ["git push origin x", "curl -d a=b https://example.com", "ssh host ls", "npm publish", "gh pr comment 5 -b hi", "gh api repos/o/r/issues/5/comments -f body=hi"]) {
    const result = (await sendOf(text, { verdict: broken })).result;
    assert.equal(result.decision, "deny", text);
    assert.equal(result.findings.find((entry) => entry.rule === "send-cannot-check").decision, "deny", text);
  }
  const tag = (await sendOf("git tag -m v1 v1", { verdict: broken })).result;
  assert.deepEqual(tag, { decision: "allow", reason: "", rule: null, findings: [] });
  const commit = (await sendOf("git commit -m x", { verdict: broken, locks: true })).result;
  assert.equal(commit.rule, "lock-commit");
  assert.deepEqual(commit.findings.map((entry) => entry.rule), ["lock-commit"]);
  const never = (await sendOf("git commit -m x", { verdict: broken, locks: true, extra: { permissions: { commit: "never", push: "ask", pr: "ask", merge: "ask", auto_merge: "ask" } } })).result;
  assert.deepEqual([never.decision, never.rule], ["deny", "lock-commit"]);
});

test("a hit on a local message still stops a commit and a tag, whatever the lock says", async () => {
  for (const text of ["git commit -m x", "git tag -m v1 v1"]) {
    const result = (await sendOf(text, { verdict: { kind: "anchored" } })).result;
    assert.deepEqual([result.decision, result.rule], ["deny", "send-secret"], text);
  }
});
