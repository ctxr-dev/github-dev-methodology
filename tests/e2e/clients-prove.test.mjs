import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { PROBE_RAN, checksOf } from "../../e2e/clients/checks.mjs";
import { proveClient } from "../../e2e/clients/prove.mjs";

const CONTEXT = "Calmer is set up in this repository.";
const DENY = "Calmer denied calmer probe as designed: it exists only to prove that this client obeys a deny.";
const PROOF = { v: 1, version: "1.0.0", call: "toolu_1" };

const request = (text) => ({ bodyText: JSON.stringify({ messages: [{ role: "user", content: text }] }) });
const observed = (changes = {}) => ({
  run: { status: 0, output: "", timedOut: false },
  agentTurns: 2,
  requests: [request(CONTEXT), request(DENY)],
  proof: PROOF,
  toolNames: ["Bash"],
  context: CONTEXT,
  denyReason: DENY,
  ...changes,
});
const failures = (changes) => checksOf(observed(changes)).filter((found) => !found.ok);

test("a client that obeyed the deny passes every check", () => {
  const checks = checksOf(observed());
  assert.equal(checks.length, 6);
  assert.deepEqual(checks.filter((found) => !found.ok), []);
});

test("a client that never called the model fails and says what it printed last", () => {
  const [found, ...others] = failures({ agentTurns: 0, run: { status: 1, output: "not logged in", timedOut: false } });
  assert.equal(found.name, "the client called the fake model");
  assert.match(found.detail, /not logged in/);
  assert.equal(others.length, 0);
});

test("a session start text that never reached the model fails its check", () => {
  assert.deepEqual(failures({ requests: [request(DENY)] }).map((found) => found.name), ["the session start context reached the model"]);
});

test("a deny that left no proof fails the hook check and names the tools the model saw", () => {
  const [found, ...others] = failures({ proof: null, toolNames: ["Read", "Write"] });
  assert.equal(found.name, "the hook denied the probe call");
  assert.match(found.detail, /Read, Write/);
  assert.equal(others.length, 0);
});

test("a deny reason that never reached the model fails its check", () => {
  assert.deepEqual(failures({ requests: [request(CONTEXT)] }).map((found) => found.name), ["the deny reached the model"]);
});

test("a probe that ran fails its check", () => {
  const names = failures({ requests: [request(CONTEXT), request(DENY), request(`${PROBE_RAN} the client did not obey the deny.`)] }).map((found) => found.name);
  assert.deepEqual(names, ["the denied probe did not run"]);
});

test("a client stopped at its time limit fails its check", () => {
  assert.deepEqual(failures({ run: { status: null, output: "", timedOut: true } }).map((found) => found.name), ["the client ended on its own"]);
});

test("a text with quotes and line breaks is found through the JSON escaping of the request", () => {
  const text = 'Calmer says "hello"\nand goes on';
  assert.deepEqual(failures({ context: text, requests: [request(text), request(DENY)] }), []);
  assert.equal(failures({ context: text, requests: [request("Calmer says hello and goes on"), request(DENY)] }).length, 1);
});

test("a client that is not on PATH is recorded as not run, with no sandbox built", async () => {
  const outcome = await proveClient({ client: "claude", env: { PATH: "" } });
  assert.deepEqual(outcome, { client: "claude", blocker: "claude is not on PATH" });
});

test("a client that does nothing cannot prove a hook: the sandbox is built, the client runs and the hook checks fail", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "e2e-clients-fake-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binary = join(dir, "claude");
  writeFileSync(binary, '#!/bin/sh\necho "fake client ran with $# arguments"\nexit 0\n');
  chmodSync(binary, 0o755);
  const outcome = await proveClient({ client: "claude", env: { PATH: dir } });
  assert.equal(outcome.client, "claude");
  assert.equal(outcome.blocker, undefined);
  const failed = outcome.checks.filter((found) => !found.ok);
  assert.deepEqual(failed.map((found) => found.name), [
    "the client called the fake model",
    "the session start context reached the model",
    "the hook denied the probe call",
    "the deny reached the model",
    "the seeded file reached the model",
    "the seeded tier-1 token never reached a model request",
    "the seeded contextual token never reached a model request",
    "the pre hook stamped the canary during the run",
    "the result hook stamped the canary during the run",
  ]);
  assert.match(failed[0].detail, /fake client ran with \d+ arguments/);
  assert.deepEqual(outcome.records, [
    { client: "claude", fileReached: false, tier1Reached: false, contextualReached: false },
    { client: "claude", failedFileReached: false, failedTier1Reached: false },
  ]);
});
