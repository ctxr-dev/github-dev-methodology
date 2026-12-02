import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { archive, run } from "../tools/openspec/archive.mjs";
import { check as checkReceipts, sha256 } from "../tools/openspec/guards/receipts.mjs";
import {
  addChange, ALPHA_DELTA, AMEND_DELTA, BETA_DELTA, commitAll, git, readText, REMOVE_DELTA, setup, T2,
} from "./archive-sandbox.mjs";
import { archivedDir } from "./chain-fixtures.mjs";

const WAVE_ONE = { capabilities: [], prefixes: [], wave: 1, needs: [] };
const TWO_CHANGES = { alpha: {}, beta: { deltas: { "process/beta": BETA_DELTA } } };

test("a clean change is archived: the specs change, the folder moves and the receipt is written", async () => {
  const { root, options } = setup();
  const { archivedAs, receipt } = await archive(options("alpha"));
  assert.equal(archivedAs, "2026-11-30-alpha");
  assert.ok(existsSync(join(root, archivedDir("alpha"))));
  assert.ok(!existsSync(join(root, "openspec/changes/alpha")));
  assert.match(readText(root, "openspec/specs/process/alpha/spec.md"), /### Requirement: Alpha\nThe system SHALL alpha\./);
  assert.deepEqual(JSON.parse(readText(root, "openspec/receipts/alpha.json")), receipt);
});

test("the receipt records the change, the version, the time, the checks and the touched specs", async () => {
  const { root, options } = setup();
  const { receipt } = await archive(options("alpha"));
  assert.equal(receipt.change, "alpha");
  assert.equal(receipt.openspec, "1.14.1");
  assert.equal(receipt.time, "2026-11-30T10:00:00.000Z");
  assert.deepEqual(receipt.checks, ["tree", "tasks", "delta-lint", "disjoint", "refs", "ledger", "receipts", "order", "validate", "specs"]);
  assert.deepEqual(receipt.before, {});
  assert.deepEqual(receipt.after, { "specs/process/alpha/spec.md": sha256(readText(root, "openspec/specs/process/alpha/spec.md")) });
  assert.equal(receipt.base, undefined);
});

test("the delta digest is recomputable from the delta file and the whole chain passes", async () => {
  const { root, options } = setup();
  const { receipt } = await archive(options("alpha"));
  assert.equal(receipt.delta, sha256(`${sha256(ALPHA_DELTA)}  process/alpha/spec.md\n`));
  assert.deepEqual(await checkReceipts({ root }), []);
});

test("a base.json in the change is recorded in the receipt by its digest", async () => {
  const { root, options } = setup({ changes: { alpha: { base: "{}\n" } } });
  const { receipt } = await archive(options("alpha"));
  assert.equal(receipt.base, sha256("{}\n"));
  assert.deepEqual(await checkReceipts({ root }), []);
});

test("a second archive continues the chain from the first", async () => {
  const { root, options } = setup({ changes: TWO_CHANGES });
  const first = await archive(options("alpha"));
  commitAll(root);
  const second = await archive(options("beta", { now: () => T2 }));
  assert.deepEqual(second.receipt.before, {});
  assert.deepEqual(Object.keys(second.receipt.after), ["specs/process/beta/spec.md"]);
  assert.ok(first.receipt.time < second.receipt.time);
  assert.deepEqual(await checkReceipts({ root }), []);
});

test("an amend that modifies an archived requirement records the before and after digests", async () => {
  const { root, options } = setup();
  const first = await archive(options("alpha"));
  addChange(root, "amend-alpha-1", { deltas: { "process/alpha": AMEND_DELTA }, ownership: { ...WAVE_ONE, needs: ["alpha"] } });
  commitAll(root);
  const second = await archive(options("amend-alpha-1", { now: () => T2 }));
  assert.deepEqual(second.receipt.before, first.receipt.after);
  assert.notDeepEqual(second.receipt.after, first.receipt.after);
  assert.match(readText(root, "openspec/specs/process/alpha/spec.md"), /SHALL alpha and then rest\./);
  assert.deepEqual(await checkReceipts({ root }), []);
});

test("a removal leaves the requirement absent and the receipt records the file", async () => {
  const { root, options } = setup();
  await archive(options("alpha"));
  addChange(root, "drop-alpha-1", { deltas: { "process/alpha": REMOVE_DELTA }, ownership: WAVE_ONE });
  commitAll(root);
  const { receipt } = await archive(options("drop-alpha-1", { now: () => T2 }));
  assert.ok(!readText(root, "openspec/specs/process/alpha/spec.md").includes("### Requirement: Alpha"));
  assert.deepEqual(Object.keys(receipt.before), ["specs/process/alpha/spec.md"]);
  assert.deepEqual(await checkReceipts({ root }), []);
});

test("a change whose archive touches no spec records an empty before and after", async () => {
  const { root, options } = setup({ changes: { docs: { deltas: {} } } });
  const { receipt } = await archive(options("docs"));
  assert.deepEqual([receipt.before, receipt.after], [{}, {}]);
  assert.deepEqual(await checkReceipts({ root }), []);
});

test("openspec validates the change, archives it with --yes, validates each merged spec and gets no skipping flag", async () => {
  const { openspec, options } = setup();
  await archive(options("alpha"));
  assert.deepEqual(openspec.calls(), [
    ["--version"],
    ["validate", "alpha", "--strict", "--type", "change"],
    ["archive", "alpha", "--yes"],
    ["validate", "process/alpha", "--strict", "--type", "spec"],
  ]);
});

test("every guard runs with the root and the change, in table order", async () => {
  const { root, stubs, options } = setup({ guards: { names: ["delta-lint", "fingerprint", "disjoint", "refs", "ledger"] } });
  const { receipt } = await archive(options("alpha"));
  assert.deepEqual(stubs.calls().map((call) => call.name), ["delta-lint", "fingerprint", "disjoint", "refs", "ledger"]);
  assert.ok(stubs.calls().every((call) => call.change === "alpha" && call.root === root));
  assert.ok(receipt.checks.includes("fingerprint"));
});

test("the fingerprint guard runs only while its file exists", async () => {
  const { stubs, options } = setup();
  const { receipt } = await archive(options("alpha"));
  assert.ok(!stubs.calls().some((call) => call.name === "fingerprint"));
  assert.ok(!receipt.checks.includes("fingerprint"));
});

test("only the folder of the archived change moves and the other change is untouched", async () => {
  const { root, options } = setup({ changes: TWO_CHANGES });
  await archive(options("alpha"));
  assert.deepEqual(readdirSync(join(root, "openspec/changes")).sort(), ["archive", "beta"]);
  assert.deepEqual(readdirSync(join(root, "openspec/receipts")), ["alpha.json"]);
  assert.match(git(root, "status", "--porcelain", "--", "openspec/changes/beta"), /^$/);
});

test("run prints the result and exits 0", async () => {
  const { root, openspec, stubs } = setup();
  const out = [];
  const code = await run(["alpha"], {
    root, openspecBin: openspec.bin, guardsDir: stubs.dir, stdout: (line) => out.push(line), stderr: (line) => out.push(`ERR ${line}`),
  });
  assert.equal(code, 0);
  assert.deepEqual(out, ["archived alpha as 2026-11-30-alpha", "receipt openspec/receipts/alpha.json"]);
});
