import assert from "node:assert/strict";
import { register } from "node:module";
import { after, test } from "node:test";
import { bareContext, buildHome } from "./lib/home-kit.mjs";

register("./lib/stub-missing-rows.mjs", import.meta.url);

const home = buildHome();
after(() => home.remove());

const AUTHORITY = "../../plugins/calmer/skills/calmer/scripts/core/authority/";
const { decide, decideLock, ROW_MODULES } = await import(`${AUTHORITY}decide.mjs`);
const matrix = await import(`${AUTHORITY}lock-matrix.mjs`);

test("decide wires the six row modules, and each exports a list of rows", () => {
  assert.equal(ROW_MODULES.length, 6);
  for (const module of ROW_MODULES) assert.ok(Array.isArray(module.rows));
  assert.ok(Object.isFrozen(ROW_MODULES));
});

test("the lock rows are among the wired rows and every wired row id is unique", () => {
  const ids = ROW_MODULES.flatMap((module) => module.rows.map((row) => row.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["lock-commit", "lock-push", "lock-merge", "lock-auto-merge", "lock-pr", "apply-gate"]) assert.ok(ids.includes(id), id);
});

test("decideLock is the pure lock matrix and the same function as its own module", () => {
  assert.equal(decideLock, matrix.decideLock);
  assert.deepEqual(decideLock({ action: "commit", authority: "never", client: "claude" }), matrix.decideLock({ action: "commit", authority: "never", client: "claude" }));
});

test("decide answers a call through the wired rows with the shape of the contract", async () => {
  const result = await decide("git commit -m x", bareContext(home));
  assert.deepEqual(Object.keys(result).sort(), ["decision", "findings", "reason", "rule"]);
  assert.ok(result.findings.some((entry) => entry.rule === "lock-commit" && entry.decision === "ask"));
  for (const entry of result.findings) assert.deepEqual(Object.keys(entry).sort().slice(0, 4), ["decision", "reason", "rule", "unit"]);
  assert.deepEqual(await decide("ls", bareContext(home)), { decision: "allow", reason: "", rule: null, findings: [] });
});

test("an unknown client is refused by the wired decide as well", async () => {
  await assert.rejects(decide("ls", bareContext(home, { client: "cursor" })), /unknown client/);
});
