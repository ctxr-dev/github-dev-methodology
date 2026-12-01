import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import { classesOf, flipped, mismatchOf, summaryOf } from "./lib/matrix-compare.mjs";
import { generatedMatrix, sampleOf } from "./lib/matrix-rows.mjs";
import { openMatrixWorld, runClient, widthOf } from "./lib/matrix-world.mjs";
import { claudePayload, codexPayload, ompEvent, recordedKeys } from "./lib/payloads.mjs";

const matrix = generatedMatrix();
const SHOWN = 25;
const PARTS = ["A", "B", "D90", "remote"];
const rowsOf = (client) => matrix.rows.filter((row) => row.client === client);

function decisionGrid({ parts, clients }) {
  const cells = new Map();
  for (const entry of parts.A) {
    const key = `${entry.action} | ${entry.value}`;
    const cell = cells.get(key) ?? Object.fromEntries(clients.map((client) => [client, new Set()]));
    cell[entry.client].add(entry.expected.decision);
    cells.set(key, cell);
  }
  const lines = [...cells.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, cell]) => [key, ...clients.map((client) => [...cell[client]].sort().join("/"))].join(" | "));
  return [["action | value", ...clients].join(" | "), ...lines];
}

test("the generated lock matrix is printed: its sizes, then the decision of every action under every value on every client", () => {
  console.log(`lock matrix sizes: ${matrix.sizeLine}`);
  const grid = decisionGrid(matrix);
  for (const line of grid) console.log(`lock matrix | ${line}`);
  assert.match(matrix.sizeLine, /total: \d+/);
  assert.ok(grid.length > 16 * 4, `the grid holds one line for each action and value: ${grid.length} lines`);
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

async function runInOwnWorld(t, client) {
  const state = await openMatrixWorld(t, client);
  const started = Date.now();
  const judged = await runClient(state, client, rowsOf(client), widthOf());
  console.log(`lock matrix run | ${client}: ${judged.length} judgements in ${Math.round((Date.now() - started) / 1000)} s`);
  return judged;
}

function report(results) {
  for (const [key, { rows, differ, retried }] of Object.entries(summaryOf(results))) console.log(`lock matrix run | ${key}: ${rows} rows, ${differ} differ, ${retried} judged again after a slow answer`);
  for (const line of classesOf(results)) console.log(`lock matrix differs | ${line}`);
}

function assertEveryRowWasJudged(client, results) {
  const idsOf = (via) => results.filter((result) => result.via === via).map(({ row }) => row.id).sort();
  assert.deepEqual(idsOf("hook"), rowsOf(client).map(({ id }) => id).sort(), `every row of ${client} went through the product hook once`);
  assert.deepEqual(idsOf("launcher"), sampleOf(rowsOf(client)).map(({ id }) => id).sort(), `the sample of ${client} went through its real launcher`);
}

function assertComparisonCatchesFlips(results) {
  const controls = results.filter(({ row, mismatch }) => mismatch === null && flipped(row) !== null);
  assert.ok(controls.length > 0, "no row is left to flip");
  const unflagged = controls.filter(({ row, actual }) => mismatchOf(flipped(row), actual) === null).map(({ row }) => row.id);
  assert.deepEqual(unflagged.slice(0, SHOWN), [], `${unflagged.length} flipped oracle rows were not caught`);
}

describe("every row of the lock matrix goes through the product hook of its client and gets the decision of the oracle, and a sample of each family goes through the real launcher", { concurrency: true }, () => {
  for (const client of matrix.clients) {
    it(client, async (t) => {
      const results = await runInOwnWorld(t, client);
      report(results);
      assertEveryRowWasJudged(client, results);
      assertComparisonCatchesFlips(results);
      const failures = results.filter(({ mismatch }) => mismatch !== null);
      const shown = failures.slice(0, SHOWN).map(({ row, via, call, mismatch }) => `${row.id} [${via}: ${call}]: ${mismatch}`);
      assert.deepEqual(shown, [], `${failures.length} of ${results.length} judgements differ from the oracle on ${client}`);
    });
  }
});
