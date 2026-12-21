import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECK_STEPS, CLIENTS, CLIENTS_EXEMPT, MATRIX_ENTRIES, clientProblems, verify } from "../tools/gate/verify.mjs";

const FINGERPRINT = "a".repeat(64);
const passing = (name) => ({ name, total: 4, failed: 0, skipped: 0 });
const unavailable = (name) => ({ name, notRun: "unavailable: needs the real checkout" });
const perClient = (clients = CLIENTS) => clients.map(passing);
const OWNER_RUN = ["e2e:live", "e2e:clients"];
const exportCheck = () => CHECK_STEPS.map((name) => (OWNER_RUN.includes(name) ? unavailable(name) : passing(name)));

function record(overrides = {}) {
  return {
    v: 1,
    fingerprint: FINGERPRINT,
    gateDigest: "b".repeat(64),
    node: "22.22.3",
    check: exportCheck(),
    matrix: MATRIX_ENTRIES.map(passing),
    "e2e-live": [passing("live")],
    "e2e-clients": perClient(),
    evals: perClient(),
    ...overrides,
  };
}

const GATE_DIGEST = "b".repeat(64);
const release = (value) => verify({ record: value, fingerprint: FINGERPRINT, gateDigest: GATE_DIGEST, release: true });
const push = (value) => verify({ record: value, fingerprint: FINGERPRINT, gateDigest: GATE_DIGEST });
const text = (result) => result.problems.join("\n");

test("the three clients a release names are claude, codex and omp", () => {
  assert.deepEqual(CLIENTS, ["claude", "codex", "omp"]);
});

test("a release passes when the export left e2e:live and e2e:clients unavailable and the owner-run sections cover them", () => {
  assert.deepEqual(release(record()), { ok: true, problems: [] });
});

test("an unavailable e2e:live in check is covered only by a passing e2e-live section", () => {
  const missing = release(record({ "e2e-live": undefined }));
  assert.match(text(missing), /e2e-live: no section in the record/);
  assert.match(text(missing), /check: e2e:live: unavailable \(needs the real checkout\), and a release needs every step to run/);
  const failing = release(record({ "e2e-live": [{ ...passing("live"), failed: 1 }] }));
  assert.match(text(failing), /e2e-live: live: 1 failed/);
  assert.match(text(failing), /check: e2e:live: unavailable/);
  const unavailableSection = release(record({ "e2e-live": [unavailable("live")] }));
  assert.match(text(unavailableSection), /e2e-live: live: unavailable/);
  assert.match(text(unavailableSection), /check: e2e:live: unavailable/);
});

test("an unavailable e2e:clients in check is covered only by a passing e2e-clients section", () => {
  const missing = release(record({ "e2e-clients": undefined }));
  assert.match(text(missing), /check: e2e:clients: unavailable \(needs the real checkout\), and a release needs every step to run/);
  const failing = release(record({ "e2e-clients": [passing("claude"), passing("codex"), { ...passing("omp"), failed: 1 }] }));
  assert.match(text(failing), /e2e-clients: omp: 1 failed/);
  assert.match(text(failing), /check: e2e:clients: unavailable/);
  const unavailableSection = release(record({ "e2e-clients": perClient().map(({ name }) => unavailable(name)) }));
  assert.match(text(unavailableSection), /e2e-clients: claude: unavailable/);
  assert.match(text(unavailableSection), /check: e2e:clients: unavailable/);
});

test("an unavailable step other than the two owner-run steps still fails a release", () => {
  const check = CHECK_STEPS.map((name) => (name === "plugin" ? unavailable(name) : passing(name)));
  assert.match(text(release(record({ check }))), /check: plugin: unavailable \(needs the real checkout\), and a release needs every step to run/);
});

test("an e2e-clients section that names one client fails a release and names the missing clients", () => {
  const result = release(record({ "e2e-clients": perClient(["claude"]) }));
  assert.equal(result.ok, false);
  assert.match(text(result), /e2e-clients: codex is missing/);
  assert.match(text(result), /e2e-clients: omp is missing/);
  assert.doesNotMatch(text(result), /e2e-clients: claude is missing/);
});

test("an evals section that names one client fails a release and names the missing clients", () => {
  const result = release(record({ evals: perClient(["omp"]) }));
  assert.equal(result.ok, false);
  assert.match(text(result), /evals: claude is missing/);
  assert.match(text(result), /evals: codex is missing/);
  assert.doesNotMatch(text(result), /evals: omp is missing/);
});

test("a push needs neither client section to name every client", () => {
  assert.deepEqual(push(record({ "e2e-clients": perClient(["claude"]), evals: perClient(["claude"]) })), { ok: true, problems: [] });
});

test("the list of clients a release lets be left out is empty", () => {
  assert.deepEqual(CLIENTS_EXEMPT, []);
});

test("a client on the exempt list may be left out of a section, and only that client", () => {
  const entries = perClient(["claude", "codex"]);
  assert.deepEqual(clientProblems(entries, "evals", ["omp"]), []);
  assert.deepEqual(clientProblems(entries, "evals", []), ["evals: omp is missing"]);
  assert.deepEqual(clientProblems(perClient(["claude"]), "evals", ["omp"]), ["evals: codex is missing"]);
});
