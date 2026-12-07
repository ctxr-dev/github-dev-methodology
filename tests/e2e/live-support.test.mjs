import assert from "node:assert/strict";
import { test } from "node:test";
import { POLL_ATTEMPTS, POLL_GAP_MS, base64, isSha, untilFound } from "../../e2e/live/support.mjs";

test("a read that is found at once is the only read and nothing waits", async () => {
  const reads = [];
  const waits = [];
  const latest = await untilFound(async () => (reads.push("read"), "found"), (value) => value === "found", async (ms) => waits.push(ms));
  assert.equal(latest, "found");
  assert.deepEqual(reads, ["read"]);
  assert.deepEqual(waits, []);
});

test("every read that is not found waits one gap first, and the first found read ends the loop", async () => {
  let reads = 0;
  const waits = [];
  const latest = await untilFound(async () => (reads += 1), (value) => value === 4, async (ms) => waits.push(ms));
  assert.equal(latest, 4);
  assert.deepEqual(waits, [POLL_GAP_MS, POLL_GAP_MS, POLL_GAP_MS]);
});

test("a read that is never found is read the attempt limit times and the last read is the answer", async () => {
  let reads = 0;
  const waits = [];
  const latest = await untilFound(async () => (reads += 1), () => false, async (ms) => waits.push(ms));
  assert.equal(reads, POLL_ATTEMPTS);
  assert.equal(latest, POLL_ATTEMPTS);
  assert.equal(waits.length, POLL_ATTEMPTS - 1);
});

test("a sha is forty lower-case hex digits and a file is sent as base64", () => {
  assert.equal(isSha("a".repeat(40)), true);
  for (const wrong of ["a".repeat(39), "A".repeat(40), `${"a".repeat(39)}g`, null, undefined]) assert.equal(isSha(wrong), false, String(wrong));
  assert.equal(base64("hi\n"), "aGkK");
});
