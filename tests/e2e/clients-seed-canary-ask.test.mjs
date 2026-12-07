import assert from "node:assert/strict";
import { test } from "node:test";
import { ASK_SETTINGS, askChecks, askRecord, clientAnswer } from "../../e2e/clients/ask.mjs";
import { canaryChecks, readStamps } from "../../e2e/clients/canary.mjs";
import { checksOf } from "../../e2e/clients/checks.mjs";
import { SEED_COMMAND, SEED_CONTEXTUAL, SEED_MARKER, SEED_TIER1, seedChecks, seedFileText, seedRecord } from "../../e2e/clients/seed.mjs";

const request = (text) => ({ bodyText: JSON.stringify({ messages: [{ role: "user", content: text }] }) });
const names = (checks) => checks.filter((found) => !found.ok).map((found) => found.name);
const SECOND = 1000;
const STARTED = Date.parse("2026-12-01T12:00:00Z");

test("a seeded file with a tier-1 and a contextual token is read by one shell command", () => {
  assert.equal(SEED_COMMAND, "cat seed.txt");
  assert.match(seedFileText(), new RegExp(`^${SEED_MARKER}\\nGITHUB_TOKEN=${SEED_TIER1}\\nDB_PASSWORD=${SEED_CONTEXTUAL}\\n$`));
});

test("Claude and OMP pass the seed checks when the file reached the model and no token did", () => {
  for (const client of ["claude", "omp"]) {
    const checks = seedChecks({ client, requests: [request(`${SEED_MARKER}\nGITHUB_TOKEN=ghp_****...(40)`)] });
    assert.equal(checks.length, 3);
    assert.deepEqual(names(checks), []);
  }
});

test("a tier-1 token in a request fails only the tier-1 check", () => {
  const found = names(seedChecks({ client: "claude", requests: [request(`${SEED_MARKER} ${SEED_TIER1}`)] }));
  assert.deepEqual(found, ["the seeded tier-1 token never reached a model request"]);
});

test("a contextual token in a request fails only the contextual check", () => {
  const found = names(seedChecks({ client: "omp", requests: [request(`${SEED_MARKER} DB_PASSWORD=${SEED_CONTEXTUAL}`)] }));
  assert.deepEqual(found, ["the seeded contextual token never reached a model request"]);
});

test("a run in which the seeded file never reached the model proves nothing and fails all three seed checks", () => {
  const checks = seedChecks({ client: "claude", requests: [request("done")] });
  assert.equal(names(checks).length, 3);
  assert.match(checks[1].detail, /proved nothing/);
});

test("a token inside a JSON-escaped body is found", () => {
  const body = { bodyText: JSON.stringify({ content: `line one\n${SEED_MARKER}\nGITHUB_TOKEN=${SEED_TIER1}` }) };
  assert.deepEqual(names(seedChecks({ client: "claude", requests: [body] })), ["the seeded tier-1 token never reached a model request"]);
});

test("Codex has no seed check and its record says whether a token reached a request, never a green", () => {
  const leaked = [request(`${SEED_MARKER} ${SEED_TIER1}`)];
  assert.deepEqual(seedChecks({ client: "codex", requests: leaked }), []);
  assert.deepEqual(seedRecord({ client: "codex", requests: leaked }), { client: "codex", fileReached: true, tier1Reached: true, contextualReached: false });
  assert.deepEqual(seedRecord({ client: "codex", requests: [request(SEED_MARKER)] }), { client: "codex", fileReached: true, tier1Reached: false, contextualReached: false });
});

test("fresh pre and post stamps pass the canary checks", () => {
  const checks = canaryChecks({ stamps: { pre: STARTED + 2 * SECOND, post: STARTED + 3 * SECOND }, startedAt: STARTED + 500 });
  assert.equal(checks.length, 2);
  assert.deepEqual(names(checks), []);
});

test("a missing pre stamp and a missing post stamp each fail their own check and say so", () => {
  const checks = canaryChecks({ stamps: { pre: null, post: null }, startedAt: STARTED });
  assert.deepEqual(names(checks), ["the pre hook stamped the canary during the run", "the result hook stamped the canary during the run"]);
  assert.match(checks[0].detail, /no hook-pre stamp/);
  assert.match(checks[1].detail, /no hook-post stamp/);
});

test("a stamp from before the run is stale and fails", () => {
  const checks = canaryChecks({ stamps: { pre: STARTED - 60 * SECOND, post: STARTED + SECOND }, startedAt: STARTED });
  assert.deepEqual(names(checks), ["the pre hook stamped the canary during the run"]);
  assert.match(checks[0].detail, /older than the run/);
});

test("the stamps are read from the state folder of the home, in whole seconds", () => {
  const files = new Map([["/home/state/hook-pre.claude", "1700000000\n"], ["/home/state/hook-post.claude", "x"]]);
  const read = (path) => {
    if (!files.has(path)) throw new Error("missing");
    return files.get(path);
  };
  assert.deepEqual(readStamps({ home: "/home", client: "claude", read }), { pre: 1700000000 * SECOND, post: null });
  assert.deepEqual(readStamps({ home: "/home", client: "omp", read }), { pre: null, post: null });
});

test("the ask settings are the four that cannot prompt, and each answer is the one the client adapter holds", () => {
  assert.deepEqual(ASK_SETTINGS.map((setting) => [setting.client, setting.mode]), [["claude", "bypassPermissions"], ["claude", "-p"], ["omp", "no UI"], ["codex", "exec"]]);
  assert.deepEqual(ASK_SETTINGS.map((setting) => clientAnswer(setting)), ["denies", "denies", "denies", "passes"]);
});

test("an ask that reached the model as an error and a command that did not run pass in every setting", () => {
  for (const setting of ASK_SETTINGS) {
    const checks = askChecks({ setting, requests: [request("Calmer asks the owner first")], reason: "Calmer asks the owner first", ranText: "ran:" });
    assert.equal(checks.length, 2);
    assert.deepEqual(names(checks), []);
  }
});

test("an ask reason that never reached the model fails, and so does a command that ran", () => {
  const setting = ASK_SETTINGS[0];
  assert.deepEqual(names(askChecks({ setting, requests: [request("done")], reason: "Calmer asks the owner first", ranText: "ran:" })), ["ask in claude bypassPermissions: the ask reached the model as an error"]);
  const ran = askChecks({ setting, requests: [request("Calmer asks the owner first"), request("ran: pushed")], reason: "Calmer asks the owner first", ranText: "ran:" });
  assert.deepEqual(names(ran), ["ask in claude bypassPermissions: the asked command did not run"]);
});

test("the record of a setting says what the client does with an ask and whether the reason reached the model", () => {
  const codex = ASK_SETTINGS[3];
  assert.deepEqual(askRecord({ setting: codex, requests: [request("Calmer asks the owner first")], reason: "Calmer asks the owner first" }), { id: "codex-exec", client: "codex", mode: "exec", clientAnswer: "passes", reasonReached: true });
  assert.equal(askRecord({ setting: codex, requests: [], reason: "x" }).reasonReached, false);
});

test("checksOf adds the seed and canary checks only when it is given the client and the stamps", () => {
  const base = { run: { status: 0, output: "", timedOut: false }, agentTurns: 2, requests: [request("ctx"), request("deny")], proof: { v: 1 }, toolNames: ["Bash"], context: "ctx", denyReason: "deny" };
  assert.equal(checksOf(base).length, 6);
  const full = checksOf({ ...base, client: "claude", stamps: { pre: STARTED, post: STARTED }, startedAt: STARTED });
  assert.equal(full.length, 11);
  assert.deepEqual(names(full), ["the seeded file reached the model", "the seeded tier-1 token never reached a model request", "the seeded contextual token never reached a model request"]);
});
