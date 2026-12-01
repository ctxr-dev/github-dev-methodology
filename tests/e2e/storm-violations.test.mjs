import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { violationsOf } from "../../e2e/scenarios/lib/storm-violations.mjs";

const capture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/e2e/${name}.json`, import.meta.url), "utf8"));
const slowStartUp = capture("storm-slow-start-up");
const noSpacing = capture("storm-no-spacing");

const limitedOf = (calls) => calls.find((call) => call.status === 403);
const write = (dispatched, extra = {}) => ({ operation: "CreateIssue", write: true, status: 200, argv: "api graphql", dispatched, returned: dispatched + 60, ...extra });
const storm = (afterGate) => [write(0, { status: 403, returned: 1200 }), write(1000), ...afterGate.map((dispatched) => write(dispatched))];
const PACED = [3300, 5300, 7300, 9300, 11300, 13300, 15300];

test("a storm captured on a machine so loaded that each fake gh process started up to 1.1 s late has no violation", () => {
  assert.equal(slowStartUp.length, 29);
  assert.deepEqual(violationsOf({ calls: slowStartUp, limited: limitedOf(slowStartUp) }), []);
});

test("the same capture read at the moment each fake gh process started shows the start-up delay as violations", () => {
  const atStartUp = slowStartUp.map((call) => ({ ...call, dispatched: call.spawned, returned: call.end }));
  const found = violationsOf({ calls: atStartUp, limited: limitedOf(atStartUp) });
  assert.ok(found.some((line) => /inside its 2000 ms gate/.test(line)), found.join("; "));
  assert.ok(found.some((line) => /under the 1000 ms spacing/.test(line)), found.join("; "));
});

test("a storm captured from a product whose spacing was set to 0 fails on the spacing and on the doubled spacing", () => {
  assert.equal(noSpacing.length, 33);
  const found = violationsOf({ calls: noSpacing, limited: limitedOf(noSpacing) });
  assert.equal(found.filter((line) => /were sent \d+ ms apart, under the 1000 ms spacing/.test(line)).length, 7, found.join("; "));
  assert.ok(found.some((line) => /writes after the limit spanned \d+ ms, under the \d+ ms that the doubled spacing needs/.test(line)), found.join("; "));
});

test("a write sent while the limited write was still in flight is not inside the gate", () => {
  assert.deepEqual(violationsOf({ calls: storm(PACED), limited: storm(PACED)[0] }), []);
});

test("a call sent inside the gate fails, and so does a read", () => {
  const sentInside = storm([2000, ...PACED.slice(1)]);
  assert.deepEqual(violationsOf({ calls: sentInside, limited: sentInside[0] }), ["CreateIssue was sent 800 ms after the secondary limit came back, inside its 2000 ms gate"]);
  const read = write(2000, { write: false, operation: "Snapshot" });
  const withRead = [...storm(PACED), read];
  assert.deepEqual(violationsOf({ calls: withRead, limited: withRead[0] }), ["Snapshot was sent 800 ms after the secondary limit came back, inside its 2000 ms gate"]);
});

test("the login lookup that every process makes before it can read the gate is not held by it", () => {
  const probe = write(2000, { write: false, operation: null, argv: "api user" });
  const calls = [...storm(PACED), probe];
  assert.deepEqual(violationsOf({ calls, limited: calls[0] }), []);
});

test("writes sent with no spacing fail on the spacing and on the doubled spacing after the limit", () => {
  const unspaced = storm([3300, 3320, 3340, 3360, 3380, 3400, 3420]);
  const found = violationsOf({ calls: unspaced, limited: unspaced[0] });
  assert.equal(found.filter((line) => /were sent \d+ ms apart, under the 1000 ms spacing/.test(line)).length, 6);
  assert.ok(found.includes("the 7 writes after the limit spanned 120 ms, under the 11600 ms that the doubled spacing needs"), found.join("; "));
});

test("writes spaced by the plain spacing after a limit fail on the doubled spacing alone", () => {
  const plain = storm([3300, 4300, 5300, 6300, 7300, 8300, 9300]);
  assert.deepEqual(violationsOf({ calls: plain, limited: plain[0] }), ["the 7 writes after the limit spanned 6000 ms, under the 11600 ms that the doubled spacing needs"]);
});

test("a call with no stamp from the product is a failure and never a pass", () => {
  const calls = storm(PACED);
  calls[4] = { ...calls[4], dispatched: undefined };
  assert.deepEqual(violationsOf({ calls, limited: calls[0] }), ["1 of 9 calls carry no dispatch stamp from the product"]);
});

test("a storm with fewer than two writes after the limit is a failure", () => {
  const calls = [write(0, { status: 403, returned: 100 }), write(3000)];
  assert.deepEqual(violationsOf({ calls, limited: calls[0] }), ["only 1 write was sent after the limit, so the doubled spacing was not exercised"]);
});
