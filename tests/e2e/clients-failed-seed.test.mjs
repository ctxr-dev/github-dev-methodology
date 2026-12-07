import assert from "node:assert/strict";
import { test } from "node:test";
import { checksOf } from "../../e2e/clients/checks.mjs";
import { FAILED_COMMAND, FAILED_MARKER, FAILED_TIER1, failedChecks, failedFileText, failedRecord } from "../../e2e/clients/failed-seed.mjs";
import { PROBE_COMMAND, probeScript } from "../../e2e/clients/script.mjs";
import { SEED_COMMAND } from "../../e2e/clients/seed.mjs";

const request = (text) => ({ bodyText: JSON.stringify({ messages: [{ role: "user", content: text }] }) });
const names = (checks) => checks.filter((found) => !found.ok).map((found) => found.name);
const REACHED_CHECK = "the failed call reached the model";
const TOKEN_CHECK = "the seeded token of a failed call never reached a model request";

test("a failed call is one shell command that prints a file with an error line that holds a token and then fails", () => {
  assert.equal(FAILED_COMMAND, "cat seed-failed.txt; false");
  assert.match(failedFileText(), new RegExp(`^${FAILED_MARKER}\\nerror: bad credential ${FAILED_TIER1}\\n$`));
});

test("OMP passes the failed-call checks when the failed call reached the model and its token did not", () => {
  const checks = failedChecks({ client: "omp", requests: [request(`${FAILED_MARKER}\nerror: bad credential ghp_****...(40)`)] });
  assert.equal(checks.length, 2);
  assert.deepEqual(names(checks), []);
});

test("a token of a failed call in a request fails only the token check", () => {
  const found = names(failedChecks({ client: "omp", requests: [request(`${FAILED_MARKER}\nerror: bad credential ${FAILED_TIER1}`)] }));
  assert.deepEqual(found, [TOKEN_CHECK]);
});

test("a run in which the failed call never reached the model proves nothing and fails both checks", () => {
  const checks = failedChecks({ client: "omp", requests: [request("done")] });
  assert.deepEqual(names(checks), [REACHED_CHECK, TOKEN_CHECK]);
  assert.match(checks[1].detail, /proved nothing/);
});

test("a token inside a JSON-escaped body is found", () => {
  const body = { bodyText: JSON.stringify({ content: `line one\n${FAILED_MARKER}\nerror: bad credential ${FAILED_TIER1}` }) };
  assert.deepEqual(names(failedChecks({ client: "omp", requests: [body] })), [TOKEN_CHECK]);
});

test("Claude and Codex have no failed-call check and their record says whether the token reached a request, never a green", () => {
  const leaked = [request(`${FAILED_MARKER} ${FAILED_TIER1}`)];
  for (const client of ["claude", "codex"]) {
    assert.deepEqual(failedChecks({ client, requests: leaked }), []);
    assert.deepEqual(failedRecord({ client, requests: leaked }), { client, failedFileReached: true, failedTier1Reached: true });
  }
  assert.deepEqual(failedRecord({ client: "claude", requests: [request(FAILED_MARKER)] }), { client: "claude", failedFileReached: true, failedTier1Reached: false });
});

test("checksOf adds the failed-call checks for OMP only", () => {
  const base = { run: { status: 0, output: "", timedOut: false }, agentTurns: 2, requests: [request("ctx"), request("deny")], proof: { v: 1 }, toolNames: ["bash"], context: "ctx", denyReason: "deny" };
  assert.equal(checksOf({ ...base, client: "claude" }).length, 9);
  const omp = checksOf({ ...base, client: "omp" });
  assert.equal(omp.length, 11);
  assert.deepEqual(names(omp).slice(-2), [REACHED_CHECK, TOKEN_CHECK]);
});

test("the scripted model probes the hook, reads the seeded file, runs the failing read and then ends", () => {
  const seen = { toolNames: [] };
  const next = probeScript(seen);
  const context = { toolNames: ["bash"] };
  const turns = [next(context), next(context), next(context), next(context)];
  assert.deepEqual(turns.map((turn) => turn.tool?.input.command), [PROBE_COMMAND, SEED_COMMAND, FAILED_COMMAND, undefined]);
  assert.deepEqual(seen.toolNames, ["bash"]);
});
