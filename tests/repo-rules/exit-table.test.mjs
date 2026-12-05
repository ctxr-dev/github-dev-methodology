import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { CLIENT_FACTS, createClientAdapter } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createFakeClient } from "../helpers/fake-client.mjs";
import { compareFacts, parseTable, tableFacts } from "./lib/exit-table.mjs";
import { REPO_ROOT, SCRIPTS_DIR, tmpDir } from "../seams/lib/tmp.mjs";

const markdown = readFileSync(join(REPO_ROOT, "tests/fixtures/live/exit-table.md"), "utf8");
const clone = () => JSON.parse(JSON.stringify(CLIENT_FACTS));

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

test("an adapter file under clients/ must carry the frozen facts of its client", async (t) => {
  const present = ["claude", "codex", "omp"].filter((id) => existsSync(join(SCRIPTS_DIR, "clients", `${id}.mjs`)));
  for (const id of present) {
    const loaded = await import(pathToFileURL(join(SCRIPTS_DIR, "clients", `${id}.mjs`)).href);
    assert.deepEqual(loaded.adapter?.facts, CLIENT_FACTS[id], `${id} adapter`);
  }
  const folder = tmpDir(t);
  mkdirSync(join(folder, "clients"));
  writeFileSync(join(folder, "clients/codex.mjs"), `export const adapter = { facts: { denyForm: "exit2" } };\n`);
  const loaded = await import(pathToFileURL(join(folder, "clients/codex.mjs")).href);
  assert.notDeepEqual(loaded.adapter.facts, CLIENT_FACTS.codex);
});
