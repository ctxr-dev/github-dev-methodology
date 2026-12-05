import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, describe, it, test } from "node:test";
import { runFront } from "./lib/gh-front.mjs";
import { handCases } from "./lib/matrix-cases.mjs";
import { classesOf, flipped, mismatchOf, summaryOf } from "./lib/matrix-compare.mjs";
import { chunksOf, generatedMatrix, sampleOf } from "./lib/matrix-rows.mjs";
import { openMatrixWorld, runClient, widthOf } from "./lib/matrix-world.mjs";
import { claudePayload, claudeSessionStart, codexPayload, codexSessionStart, ompEvent, recordedKeys } from "./lib/payloads.mjs";

const matrix = generatedMatrix();
const SHOWN = 25;
const CHUNK = 60;
const CONCURRENT_CHUNKS = 4;
const PARTS = ["A", "B", "D", "D90", "E", "remote"];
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

test("the session start payloads that the matrix sends carry the keys that were recorded from the real clients", () => {
  const recorded = recordedKeys();
  const start = { cwd: "/work/proj", session: "s-1" };
  assert.deepEqual(Object.keys(claudeSessionStart(start)), recorded.claudeSessionStart);
  assert.deepEqual(Object.keys(codexSessionStart(start)), recorded.codexSessionStart);
  assert.equal(claudeSessionStart(start).hook_event_name, "SessionStart");
  assert.equal(codexSessionStart(start).hook_event_name, "SessionStart");
  assert.equal(claudeSessionStart(start).source, "startup");
  assert.equal(codexSessionStart(start).source, "startup");
});

test("the chunks of each client hold every row of it exactly once, and none is larger than the chunk size", () => {
  for (const client of matrix.clients) {
    const chunks = chunksOf(rowsOf(client), CHUNK);
    assert.deepEqual(chunks.flat().map(({ id }) => id).sort(), rowsOf(client).map(({ id }) => id).sort(), `the chunks of ${client}`);
    assert.deepEqual(chunks.filter((chunk) => chunk.length > CHUNK).map((chunk) => chunk.length), [], `chunks of ${client} larger than ${CHUNK} rows`);
  }
});

test("every chunk of each client holds a row that the negative control can flip, whatever kind of rows it holds", () => {
  for (const client of matrix.clients) {
    chunksOf(rowsOf(client), CHUNK).forEach((chunk, at) => {
      assert.ok(chunk.some((row) => flipped(row) !== null), `chunk ${at + 1} of ${client} holds ${chunk.length} rows of the part ${chunk[0].part} and none of them can be flipped`);
    });
  }
});

test("the hand-written cases of the parts D and E run each of their calls once on every client under the authority they name", () => {
  const entries = handCases();
  const seen = new Set();
  for (const { id, authority, call } of entries) {
    assert.ok(!seen.has(`${authority} | ${call}`), `${id} repeats the call ${call} under ${authority}`);
    seen.add(`${authority} | ${call}`);
  }
  for (const part of ["D", "E"]) {
    const wanted = entries.filter((entry) => entry.part === part).length;
    assert.ok(wanted > 0, `part ${part} holds no hand-written case`);
    for (const client of matrix.clients) assert.equal(rowsOf(client).filter((row) => row.part === part).length, wanted, `${client} runs every call of part ${part} once`);
  }
});

test("the negative control turns a row that must not see a rule into a row that must, and the comparison catches the answer that the oracle expected", () => {
  const absence = rowsOf("claude").find((row) => row.expect.decision === undefined && row.expect.absent !== undefined);
  assert.ok(absence, "the matrix has a row that only names a rule that must not fire");
  const answered = { decision: "allow", reason: "" };
  assert.equal(mismatchOf(absence, answered), null);
  assert.match(mismatchOf(flipped(absence), answered), /decision allow, expected deny/);
  const fired = { decision: "deny", reason: `${absence.expect.absent}: x` };
  assert.match(mismatchOf(absence, fired), /fired/);
  assert.equal(mismatchOf(flipped(absence), fired), null);
});

test("a scoped-out row runs the outCall of its form, and no other row of that form runs it", () => {
  const forms = matrix.oracle.authority.flatMap(({ action, forms: listed }) => listed.filter(({ outCall }) => outCall !== undefined).map((form) => ({ action, ...form })));
  assert.ok(forms.some(({ action }) => action === "pr-create"), "the forms of pr-create have an outCall");
  const valuesOf = (action, call) => matrix.rows.filter((row) => row.part === "A" && row.call === call && row.id.startsWith(`${action} | `)).map(({ id }) => id.split(" | ")[2]);
  for (const { action, call, outCall } of forms) {
    assert.deepEqual([...new Set(valuesOf(action, outCall))], ["scoped-out"], `${outCall} is run when scoped out, and never otherwise`);
    assert.ok(!valuesOf(action, call).includes("scoped-out"), `${call} is not run when scoped out`);
  }
});

test("the recorded help that the gh front answers with has every flag that the drift contract expects of the real gh", async () => {
  const contract = JSON.parse(readFileSync(new URL("../../plugins/calmer/skills/calmer/assets/contracts/gh.json", import.meta.url), "utf8"));
  const probes = contract.rows.filter((row) => row.kind === "exec" && row.run.includes("--help"));
  assert.ok(probes.length >= 2, "the contract probes the help of gh");
  for (const row of probes) {
    const answer = await runFront({ argv: row.run.slice(1), env: {}, cwd: process.cwd(), stdin: "", readFile: readFileSync });
    assert.equal(answer.exit, 0, `${row.id}: ${answer.stderr}`);
    assert.deepEqual(row.expect.has.filter((flag) => !answer.stdout.includes(flag)), [], `${row.id}: the recorded help lacks these flags`);
  }
});

describe("the session start that each client fires before its first row finds a healthy machine and records the git config files that the locks protect", { concurrency: CONCURRENT_CHUNKS }, () => {
  for (const client of matrix.clients) {
    it(client, async (t) => {
      const { world, gitConfig, sessionStart } = await openMatrixWorld(t, client);
      const path = join(world.home, "state", "git-config-files");
      assert.ok(existsSync(path), `${sessionStart.attempts} session starts of ${client} (the last one exited ${sessionStart.status}) wrote no record: ${sessionStart.stderr}`);
      const { files } = JSON.parse(readFileSync(path, "utf8"));
      assert.ok(files.includes(gitConfig), `the record of ${client} lists ${files.join(", ")} and not ${gitConfig}`);
      const { groups } = JSON.parse(readFileSync(join(world.home, "state", "drift.json"), "utf8"));
      const open = Object.entries(groups).filter(([, group]) => group.status !== "resolved").map(([name, group]) => `${name}: ${Object.entries(group.rows).map(([row, found]) => `${row} ${found.severity} (${found.detail})`).join("; ")}`);
      assert.deepEqual(open, [], `the session start of ${client} found drift on a machine that is healthy, and a drift caps every scoped lock`);
    });
  }
});

const totals = new Map();
const sampled = new Map();

function sampleOfClient(client) {
  if (!sampled.has(client)) sampled.set(client, new Set(sampleOf(rowsOf(client))));
  return sampled.get(client);
}

async function runChunk(t, client, rows) {
  const state = await openMatrixWorld(t, client);
  const started = Date.now();
  const judged = await runClient(state, client, rows, { sample: sampleOfClient(client), width: widthOf() });
  console.log(`lock matrix run | ${client}: ${judged.length} judgements in ${Math.round((Date.now() - started) / 1000)} s, after ${state.sessionStart.attempts} session start(s)`);
  const tally = totals.get(client) ?? { hook: 0, launcher: 0, differ: 0 };
  for (const { via, mismatch } of judged) {
    tally[via] += 1;
    if (mismatch !== null) tally.differ += 1;
  }
  totals.set(client, tally);
  return judged;
}

function report(results) {
  for (const [key, { rows, differ, retried }] of Object.entries(summaryOf(results))) console.log(`lock matrix run | ${key}: ${rows} rows, ${differ} differ, ${retried} judged again (a slow answer, or an allow that came back as something else)`);
  for (const line of classesOf(results)) console.log(`lock matrix differs | ${line}`);
}

function assertEveryRowWasJudged(client, rows, results) {
  const idsOf = (via) => results.filter((result) => result.via === via).map(({ row }) => row.id).sort();
  assert.deepEqual(idsOf("hook"), rows.map(({ id }) => id).sort(), `every row of ${client} went through the product hook once`);
  const picked = rows.filter((row) => sampleOfClient(client).has(row));
  assert.deepEqual(idsOf("launcher"), picked.map(({ id }) => id).sort(), `the sample of ${client} went through its real launcher`);
}

function assertComparisonCatchesFlips(results) {
  const controls = results.filter(({ row, mismatch }) => mismatch === null && flipped(row) !== null);
  assert.ok(controls.length > 0, "no row is left to flip");
  const unflagged = controls.filter(({ row, actual }) => mismatchOf(flipped(row), actual) === null).map(({ row }) => row.id);
  assert.deepEqual(unflagged.slice(0, SHOWN), [], `${unflagged.length} flipped oracle rows were not caught`);
}

describe("every row of the lock matrix goes through the product hook of its client and gets the decision of the oracle, and a sample of each family goes through the real launcher", { concurrency: CONCURRENT_CHUNKS }, () => {
  after(() => {
    for (const [client, { hook, launcher, differ }] of totals) console.log(`lock matrix total | ${client}: ${hook} rows through the product hook, ${launcher} through the real launcher, ${differ} differ`);
  });
  for (const client of matrix.clients) {
    const chunks = chunksOf(rowsOf(client), CHUNK);
    chunks.forEach((rows, at) => {
      it(`${client}, chunk ${at + 1} of ${chunks.length}`, async (t) => {
        const results = await runChunk(t, client, rows);
        report(results);
        assertEveryRowWasJudged(client, rows, results);
        assertComparisonCatchesFlips(results);
        const failures = results.filter(({ mismatch }) => mismatch !== null);
        const shown = failures.slice(0, SHOWN).map(({ row, via, call, mismatch }) => `${row.id} [${via}: ${call}]: ${mismatch}`);
        assert.deepEqual(shown, [], `${failures.length} of ${results.length} judgements differ from the oracle on ${client}`);
      });
    });
  }
});
