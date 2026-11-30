import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check, sha256 } from "../tools/openspec/guards/receipts.mjs";
import {
  archivedDir, mainSpecPath, put, simulateArchive, tempRoot,
} from "./chain-fixtures.mjs";
import {
  ALPHA_AMEND, ALPHA_DELTA, BETA_SPEC, chainOfTwo, FIRST_SPEC, receiptFile, rewriteReceipt, SECOND_SPEC, T1, T2, T3,
} from "./receipts-fixtures.mjs";

test("an archived change with no receipt fails", async () => {
  const root = chainOfTwo();
  rmSync(receiptFile(root, "second"));
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("archived change second has no receipt")), failures.join("\n"));
});

test("a receipt with no archived change fails", async () => {
  const root = chainOfTwo();
  rmSync(join(root, archivedDir("second")), { recursive: true });
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt second has no archived change")), failures.join("\n"));
});

test("an archived delta file edited after the archive fails", async () => {
  const root = chainOfTwo();
  put(root, `${archivedDir("first")}/specs/process/alpha/spec.md`, `${ALPHA_DELTA}\nextra\n`);
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt first: the digest of the delta files differs")), failures.join("\n"));
});

test("a hand edit of a main spec fails", async () => {
  const root = chainOfTwo();
  put(root, mainSpecPath("process/alpha"), `${SECOND_SPEC}\nhand edit\n`);
  const failures = await check({ root });
  assert.ok(
    failures.some((line) => line.includes("specs/process/alpha/spec.md: its digest is held by no receipt")),
    failures.join("\n"),
  );
});

test("a main spec that no receipt created fails", async () => {
  const root = chainOfTwo();
  put(root, mainSpecPath("process/beta"), BETA_SPEC);
  const failures = await check({ root });
  assert.ok(
    failures.some((line) => line.includes("specs/process/beta/spec.md: its digest is held by no receipt")),
    failures.join("\n"),
  );
});

test("a main spec that a receipt holds and that is missing fails", async () => {
  const root = chainOfTwo();
  rmSync(join(root, mainSpecPath("process/alpha")));
  const failures = await check({ root });
  assert.ok(
    failures.some((line) => line.includes("specs/process/alpha/spec.md: a receipt holds it and the file is missing")),
    failures.join("\n"),
  );
});

test("a receipt whose before is not the after of the receipt ahead of it breaks the chain", async () => {
  const root = chainOfTwo();
  rewriteReceipt(root, "second", (receipt) => {
    receipt.before["specs/process/alpha/spec.md"] = sha256("something else");
  });
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("broken chain: receipt second")), failures.join("\n"));
});

test("a first receipt that claims a file existed before it breaks the chain", async () => {
  const root = chainOfTwo();
  rewriteReceipt(root, "first", (receipt) => {
    receipt.before["specs/process/alpha/spec.md"] = sha256("older");
  });
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("broken chain: receipt first")), failures.join("\n"));
});

test("a receipt that is removed from the middle of the chain breaks it", async () => {
  const root = chainOfTwo();
  simulateArchive(root, {
    change: "third", time: T3, deltas: { "process/alpha": ALPHA_AMEND }, specs: { "process/alpha": FIRST_SPEC },
  });
  rmSync(receiptFile(root, "second"));
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("broken chain: receipt third")), failures.join("\n"));
  assert.ok(failures.some((line) => line.includes("archived change second has no receipt")), failures.join("\n"));
});

test("receipts are ordered by their time and not by their file names", async () => {
  const root = tempRoot("time-order");
  simulateArchive(root, {
    change: "zzz-early", time: T1, deltas: { "process/alpha": ALPHA_DELTA }, specs: { "process/alpha": FIRST_SPEC },
  });
  simulateArchive(root, {
    change: "aaa-late", time: T2, deltas: { "process/alpha": ALPHA_AMEND }, specs: { "process/alpha": SECOND_SPEC },
  });
  assert.deepEqual(await check({ root }), []);
});

test("a change that touches several capabilities records each of them", async () => {
  const root = tempRoot("many");
  const receipt = simulateArchive(root, {
    change: "both",
    time: T1,
    deltas: { "process/alpha": ALPHA_DELTA, "process/beta": ALPHA_DELTA },
    specs: { "process/alpha": FIRST_SPEC, "process/beta": BETA_SPEC },
  });
  assert.deepEqual(Object.keys(receipt.after), ["specs/process/alpha/spec.md", "specs/process/beta/spec.md"]);
  assert.deepEqual(await check({ root }), []);
});

test("a receipt that is not valid JSON fails and does not throw", async () => {
  const root = chainOfTwo();
  writeFileSync(receiptFile(root, "second"), "{not json");
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt second: not valid JSON")), failures.join("\n"));
});

test("a receipt that names another change than its file fails", async () => {
  const root = chainOfTwo();
  rewriteReceipt(root, "second", (receipt) => {
    receipt.change = "other";
  });
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt second: names the change other")), failures.join("\n"));
});

test("a receipt with a missing or malformed field fails", async () => {
  const root = chainOfTwo();
  rewriteReceipt(root, "second", (receipt) => {
    delete receipt.openspec;
    receipt.delta = "not-a-digest";
    receipt.after = [];
  });
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt second: openspec must be a version string")), failures.join("\n"));
  assert.ok(failures.some((line) => line.includes("receipt second: delta must be a sha256 digest")), failures.join("\n"));
  assert.ok(failures.some((line) => line.includes("receipt second: after must map spec paths to sha256 digests")), failures.join("\n"));
});

test("two archived folders for one change fail", async () => {
  const root = chainOfTwo();
  put(root, `${archivedDir("second", "2026-12-01")}/proposal.md`, "again");
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("change second is archived twice")), failures.join("\n"));
});

test("a base.json that the receipt does not record fails, and one it records passes", async () => {
  const root = tempRoot("base");
  simulateArchive(root, {
    change: "amend-alpha-1", time: T1, deltas: { "process/alpha": ALPHA_DELTA }, specs: { "process/alpha": FIRST_SPEC }, base: "{}\n",
  });
  assert.deepEqual(await check({ root }), []);
  put(root, `${archivedDir("amend-alpha-1")}/base.json`, "{\"x\":1}\n");
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt amend-alpha-1: the digest of base.json differs")), failures.join("\n"));
});

test("a base.json added to an archived change whose receipt has no base digest fails", async () => {
  const root = chainOfTwo();
  put(root, `${archivedDir("second")}/base.json`, "{}\n");
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt second: base.json exists and the receipt records no base digest")), failures.join("\n"));
});

test("a base digest whose base.json was removed fails", async () => {
  const root = tempRoot("base-gone");
  simulateArchive(root, {
    change: "amend-alpha-1", time: T1, deltas: { "process/alpha": ALPHA_DELTA }, specs: { "process/alpha": FIRST_SPEC }, base: "{}\n",
  });
  rmSync(join(root, archivedDir("amend-alpha-1"), "base.json"));
  const failures = await check({ root });
  assert.ok(failures.some((line) => line.includes("receipt amend-alpha-1: the receipt records a base digest and base.json is missing")), failures.join("\n"));
});
