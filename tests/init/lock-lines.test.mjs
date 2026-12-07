import assert from "node:assert/strict";
import { test } from "node:test";
import { initHarnessChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/init-harness.mjs";
import { LOCK_KEYS } from "../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";
import { lockAnswers } from "../../plugins/calmer/skills/calmer/scripts/core/init/lock-lines.mjs";
import { fullRegistry } from "./lib/flow.mjs";

const lockLevel = (registry, layers) => initHarnessChecks({ registry, layers }).find((line) => line.id === "init-locks").level;

test("M162: a lock key that the registry has no row for reads as ask, so it never shows as open", () => {
  const answers = lockAnswers({ registry: new Map(), layers: [] });
  assert.deepEqual(Object.keys(answers), LOCK_KEYS);
  assert.ok(Object.values(answers).every((answer) => answer === "ask"));
  assert.equal(lockLevel(new Map(), []), "ok");
});

test("M162: never is a closed answer, so a repository that forbids merging is not warned about", () => {
  const registry = fullRegistry();
  const forbidden = [{ scope: "global", set: { "permissions.merge": "never", "permissions.auto_merge": "never" } }];
  assert.equal(lockLevel(registry, forbidden), "ok");
  const opened = [{ scope: "global", set: { "permissions.merge": "never", "permissions.pr": "scoped" } }];
  assert.equal(lockLevel(registry, opened), "warn");
});
