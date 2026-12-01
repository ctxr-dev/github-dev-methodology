import assert from "node:assert/strict";
import { test } from "node:test";
import { claudePayload, codexPayload, ompEvent, recordedKeys } from "./lib/launchers.mjs";
import { generatedMatrix } from "./lib/matrix-rows.mjs";
import { runClients, summaryOf } from "./lib/matrix-world.mjs";

const matrix = generatedMatrix();
const WIDTH = 6;
const SHOWN = 25;
const PARTS = ["A", "B", "D90", "remote"];

function decisionGrid({ parts, clients }) {
  const cells = new Map();
  for (const entry of parts.A) {
    const key = `${entry.action} | ${entry.value}`;
    const cell = cells.get(key) ?? Object.fromEntries(clients.map((client) => [client, new Set()]));
    cell[entry.client].add(entry.expected.decision);
    cells.set(key, cell);
  }
  const rows = [...cells.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, cell]) => [key, ...clients.map((client) => [...cell[client]].sort().join("/"))].join(" | "));
  return [["action | value", ...clients].join(" | "), ...rows];
}

test("the generated lock matrix is printed: its sizes, then the decision of every action under every value on every client", () => {
  console.log(`lock matrix sizes: ${matrix.sizeLine}`);
  const grid = decisionGrid(matrix);
  for (const line of grid) console.log(`lock matrix | ${line}`);
  assert.match(matrix.sizeLine, /total: \d+/);
  assert.ok(grid.length > 16 * 4, `the grid holds an action and a value on each line: ${grid.length} lines`);
  for (const client of matrix.clients) {
    for (const part of PARTS) assert.ok(matrix.rows.some((row) => row.client === client && row.part === part), `no ${part} row for ${client}`);
  }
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

for (const launcher of ["claude", "codex", "omp"]) {
  test(`every row of the lock matrix goes through the real ${launcher} launcher and gets the decision of the oracle`, async (t) => {
    const results = await runClients(t, launcher, matrix, { width: WIDTH });
    for (const [key, { rows, differ }] of Object.entries(summaryOf(results))) console.log(`lock matrix run | ${key}: ${rows} rows, ${differ} differ`);
    const failures = results.filter(({ mismatch }) => mismatch !== null);
    const shown = failures.slice(0, SHOWN).map(({ row, call, mismatch }) => `${row.id} [${call}]: ${mismatch}`);
    assert.deepEqual(shown, [], `${failures.length} of ${results.length} rows differ from the oracle on ${launcher}`);
  });
}
