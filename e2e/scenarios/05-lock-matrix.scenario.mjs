import assert from "node:assert/strict";
import { test } from "node:test";
import { expandAuthority, expandFixed, expandProtected, expandRemoteRefs, loadOracle, sizes } from "../../tests/authority/expand.mjs";
import { claudePayload, codexPayload, ompEvent, recordedKeys } from "./lib/payloads.mjs";

const oracle = loadOracle();
const clients = Object.keys(oracle.clients);
const parts = { A: expandAuthority(oracle), B: expandFixed(oracle), D90: expandProtected(oracle), remote: expandRemoteRefs(oracle) };

function decisionGrid(rows) {
  const cells = new Map();
  for (const entry of rows) {
    const key = `${entry.action} | ${entry.value}`;
    const cell = cells.get(key) ?? Object.fromEntries(clients.map((client) => [client, new Set()]));
    cell[entry.client].add(entry.expected.decision);
    cells.set(key, cell);
  }
  const lines = [...cells.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, cell]) => [key, ...clients.map((client) => [...cell[client]].sort().join("/"))].join(" | "));
  return [["action | value", ...clients].join(" | "), ...lines];
}

test("the generated lock matrix is printed: its sizes, then the decision of every action under every value on every client", () => {
  const line = sizes({ "A (actions x values x clients)": parts.A, "B (fixed rows and near misses)": parts.B, "D90 (protected entries)": parts.D90, "remote refs": parts.remote.nearMisses });
  console.log(`lock matrix sizes: ${line}`);
  const grid = decisionGrid(parts.A);
  for (const text of grid) console.log(`lock matrix | ${text}`);
  assert.match(line, /total: \d+/);
  assert.ok(grid.length > 16 * 4, `the grid holds one line for each action and value: ${grid.length} lines`);
  for (const client of clients) {
    assert.ok(parts.A.some((entry) => entry.client === client), `no part A row for ${client}`);
    assert.ok(parts.B.some((entry) => entry.client === client), `no part B row for ${client}`);
  }
  for (const part of [parts.D90, parts.remote.positives, parts.remote.nearMisses]) assert.ok(part.length > 0);
});

test("the payloads that the matrix sends carry the keys that were recorded from the real clients", () => {
  const recorded = recordedKeys();
  const call = { command: "git status", cwd: "/work/proj", session: "s-1", callId: "c-1" };
  assert.deepEqual(Object.keys(claudePayload(call)), recorded.claude);
  assert.deepEqual(Object.keys(codexPayload(call)), recorded.codex);
  assert.deepEqual(Object.keys(ompEvent(call)), recorded.omp);
  assert.equal(codexPayload(call).permission_mode, "bypassPermissions");
  assert.equal(claudePayload(call).permission_mode, "default");
});
