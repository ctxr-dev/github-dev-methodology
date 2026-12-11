import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { CLIENT_FACTS, createClientAdapter } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createFakeClient } from "../helpers/fake-client.mjs";
import { compareFacts, parseTable, tableFacts } from "./lib/exit-table.mjs";
import { REPO_ROOT, SCRIPTS_DIR } from "../seams/lib/tmp.mjs";

const markdown = readFileSync(join(REPO_ROOT, "tests/fixtures/live/exit-table.md"), "utf8");
const clone = () => JSON.parse(JSON.stringify(CLIENT_FACTS));
const CLIENTS_DIR = join(SCRIPTS_DIR, "clients");
const adapterFile = (id) => join(CLIENTS_DIR, id, "adapter.mjs");

function adapterProblems(id, adapter) {
  const frozen = CLIENT_FACTS[id];
  const seen = { denyForm: adapter.denyForm, shellKeepsCwd: adapter.shellKeepsCwd, payloadCwdFollows: adapter.payloadCwdFollows, askTextMax: adapter.questionLimits?.textMax, askLinesMax: adapter.questionLimits?.linesMax };
  const problems = Object.entries(seen).filter(([field, value]) => value !== frozen[field]).map(([field, value]) => `${id}: adapter ${field} is ${JSON.stringify(value)} but the frozen facts say ${JSON.stringify(frozen[field])}`);
  if (adapter.id !== id) problems.unshift(`${id}: the adapter calls itself ${JSON.stringify(adapter.id)}`);
  if (JSON.stringify(adapter.facts) !== JSON.stringify(frozen)) problems.push(`${id}: adapter facts differ from the frozen facts`);
  return problems;
}

function adapterLike(id, overrides = {}) {
  const facts = CLIENT_FACTS[id];
  return { id, denyForm: facts.denyForm, shellKeepsCwd: facts.shellKeepsCwd, payloadCwdFollows: facts.payloadCwdFollows, questionLimits: { textMax: facts.askTextMax, linesMax: facts.askLinesMax }, facts, ...overrides };
}

test("every adapter equals its row of the signed wave-0 exit table", () => {
  assert.deepEqual(compareFacts(CLIENT_FACTS, markdown), []);
});

test("the table is parsed into the fields the adapters freeze", () => {
  const facts = tableFacts(markdown);
  assert.deepEqual(Object.keys(facts).sort(), ["claude", "codex", "omp"]);
  assert.deepEqual([facts.codex.askTextMax, facts.codex.failedCallEvent, facts.omp.failedCallMask, facts.claude.askTextMax], [null, null, true, 1099]);
  assert.equal(parseTable(markdown, "Adapter facts").length, 3);
  assert.throws(() => parseTable(markdown, "Nothing"), /no "Nothing" section/);
});

test("an adapter that differs from the table fails and names the client and the field", () => {
  const drifted = clone();
  drifted.codex.denyForm = "exit2";
  drifted.omp.askLinesMax = 15;
  drifted.claude.shellKeepsCwd = false;
  assert.deepEqual(compareFacts(drifted, markdown), [
    'claude: shellKeepsCwd is false but the signed exit table says true',
    'codex: denyForm is "exit2" but the signed exit table says "json"',
    'omp: askLinesMax is 15 but the signed exit table says 14',
  ]);
});

test("a client missing from the adapters, or frozen without a row, is reported", () => {
  const facts = clone();
  delete facts.omp;
  facts.vim = facts.claude;
  assert.deepEqual(compareFacts(facts, markdown), ["omp: no adapter facts are frozen for this client", "vim: frozen here but absent from the signed exit table"]);
});

test("a frozen fact that was deleted from an adapter is reported and not skipped", () => {
  const facts = clone();
  delete facts.claude.shellKeepsCwd;
  delete facts.codex.payloadCwdFollows;
  assert.deepEqual(compareFacts(facts, markdown), [
    "claude: shellKeepsCwd is missing from the adapter but the signed exit table says true",
    "codex: payloadCwdFollows is missing from the adapter but the signed exit table says false",
  ]);
});

test("Codex keeps no working folder and a FakeClient reads the same two fields through the port", () => {
  const codex = createClientAdapter("codex");
  const fake = createFakeClient({ like: "codex" });
  for (const adapter of [codex, fake]) assert.deepEqual([adapter.shellKeepsCwd, adapter.payloadCwdFollows], [false, false]);
});

test("every clients/<id>/adapter.mjs is the adapter of a frozen client and carries its frozen facts", async () => {
  const withAdapter = readdirSync(CLIENTS_DIR, { withFileTypes: true }).filter((entry) => entry.isDirectory() && existsSync(adapterFile(entry.name))).map((entry) => entry.name).sort();
  assert.deepEqual(withAdapter, Object.keys(CLIENT_FACTS).sort());
  for (const id of withAdapter) {
    const { adapter } = await import(pathToFileURL(adapterFile(id)).href);
    assert.deepEqual(adapterProblems(id, adapter), [], `${id} adapter`);
  }
});

test("an adapter written by hand with other facts than the frozen ones is reported field by field", () => {
  assert.deepEqual(adapterProblems("codex", adapterLike("codex")), []);
  const handWritten = adapterLike("codex", { denyForm: "exit2", questionLimits: { textMax: 10, linesMax: null }, facts: { ...CLIENT_FACTS.codex, denyForm: "exit2" } });
  assert.deepEqual(adapterProblems("codex", handWritten), [
    'codex: adapter denyForm is "exit2" but the frozen facts say "json"',
    "codex: adapter askTextMax is 10 but the frozen facts say null",
    "codex: adapter facts differ from the frozen facts",
  ]);
  assert.deepEqual(adapterProblems("claude", adapterLike("codex")), [
    'claude: the adapter calls itself "codex"',
    "claude: adapter shellKeepsCwd is false but the frozen facts say true",
    "claude: adapter payloadCwdFollows is false but the frozen facts say true",
    "claude: adapter askTextMax is null but the frozen facts say 1099",
    "claude: adapter askLinesMax is null but the frozen facts say 14",
    "claude: adapter facts differ from the frozen facts",
  ]);
});
