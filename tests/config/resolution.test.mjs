import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { checkRow } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { STRUCTURAL_KEYS, resolve, resolveGlobalOnly } from "../../plugins/calmer/skills/calmer/scripts/core/registry/resolve.mjs";
import { FIXTURES, GLOBAL_STAMP, REPO_STAMP, SKILL_DIR, layerDoc, read } from "./lib/world.mjs";

const rows = read(join(FIXTURES, "resolution/registry.json"));
const registry = new Map(rows.map((row) => [row.id, row]));
const tables = ["phase1", "phase2", "global-only"].map((name) => ({ name, cases: read(join(FIXTURES, `resolution/${name}.json`)).cases }));

test("the golden registry holds valid rows", () => {
  for (const row of rows) assert.deepEqual(checkRow(row, row.id), [], row.id);
});

for (const { name, cases } of tables) {
  for (const entry of cases) {
    test(`golden ${name}: ${entry.name}`, () => {
      assert.deepEqual(resolve(entry.layers, registry, entry.facts, entry.key), entry.expect);
    });
  }
}

test("the golden tables cover both phases and the global-only mode", () => {
  const [phase1, phase2, globalOnly] = tables.map((table) => table.cases);
  assert.ok(phase1.length >= 8 && phase1.every((entry) => entry.facts === undefined && STRUCTURAL_KEYS.includes(entry.key)));
  assert.ok(phase2.length >= 8 && phase2.every((entry) => entry.facts?.profile));
  assert.ok(globalOnly.length >= 5 && globalOnly.every((entry) => entry.facts?.mode === "global-only"));
  assert.ok(phase2.some((entry) => entry.expect.inert === true));
  assert.ok(phase2.some((entry) => entry.expect.source === "profile"));
});

test("phase 1 resolves the four structural keys and nothing else", () => {
  assert.deepEqual([...STRUCTURAL_KEYS], ["profile", "tracker.kind", "provider.github.hosts", "active"]);
  assert.throws(() => resolve([], registry, undefined, "size.limit"), /structural/);
  assert.throws(() => resolve([], registry, undefined, "no.such.key"), /no.such.key/);
  assert.throws(() => resolve([], registry, { profile: { id: "x", flags: {}, uses: [], inertReasons: {} }, capabilities: [], clients: [] }, "no.such.key"), /no.such.key/);
});

test("resolve is pure: frozen inputs resolve the same twice and are not changed", () => {
  const layers = [layerDoc(GLOBAL_STAMP, { reviewers: { a: { mode: "own" } } }), layerDoc(REPO_STAMP, { reviewers: { a: null } })];
  const deepFreeze = (value) => (typeof value === "object" && value !== null ? Object.values(value).forEach(deepFreeze) || Object.freeze(value) : value);
  deepFreeze(layers);
  const facts = deepFreeze({ profile: { id: "flow", flags: {}, uses: ["change-host"], inertReasons: {} }, capabilities: ["change-host"], clients: [] });
  const first = resolve(layers, registry, facts, "reviewers");
  assert.deepEqual(first, { value: {}, source: "repo" });
  assert.deepEqual(resolve(layers, registry, facts, "reviewers"), first);
  first.value.mutated = true;
  assert.deepEqual(resolve(layers, registry, facts, "reviewers").value, {});
});

test("a tombstone is removed by inheriting again, which brings the entry back", () => {
  const withTombstone = [layerDoc(GLOBAL_STAMP, { reviewers: { a: { mode: "own" }, b: { mode: "own" } } }), layerDoc(REPO_STAMP, { reviewers: { b: null } })];
  const facts = { profile: { id: "flow", flags: {}, uses: ["change-host"], inertReasons: {} }, capabilities: ["change-host"], clients: [] };
  assert.deepEqual(Object.keys(resolve(withTombstone, registry, facts, "reviewers").value), ["a"]);
  const inherited = [withTombstone[0], layerDoc(REPO_STAMP, { reviewers: {} })];
  assert.deepEqual(Object.keys(resolve(inherited, registry, facts, "reviewers").value), ["a", "b"]);
});

test("the global-only helper is the same function in global-only mode", () => {
  const global = layerDoc(GLOBAL_STAMP, { "permissions.merge": "scoped" });
  assert.deepEqual(resolveGlobalOnly(global, registry, "permissions.merge"), resolve([global], registry, { mode: "global-only" }, "permissions.merge"));
  assert.deepEqual(resolveGlobalOnly(undefined, registry, "permissions.merge"), { source: "none" });
});

test("a fresh machine resolves the shipped structural keys from the built-in defaults", () => {
  const shipped = loadRegistry(join(SKILL_DIR, "assets/registry")).rows;
  assert.deepEqual(resolve([], shipped, undefined, "profile"), { value: "branches-only", source: "default" });
  assert.deepEqual(resolve([], shipped, undefined, "tracker.kind"), { value: "none", source: "default" });
  assert.deepEqual(resolve([], shipped, undefined, "provider.github.hosts"), { value: ["github.com"], source: "default" });
  assert.deepEqual(resolve([], shipped, undefined, "active"), { value: false, source: "default" });
});
