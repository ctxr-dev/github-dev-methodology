import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { reconcile } from "../../plugins/calmer/skills/calmer/scripts/core/merge/governance-baseline.mjs";
import { ON_DISK_VERSION, createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "./lib/masker.mjs";
import { REPO_ROOT, SKILL_DIR } from "./lib/tmp.mjs";

const FILE = join(REPO_ROOT, "tests/fixtures/state/v2/home/repos/github.com/acme/widgets/fingerprint.json");
const KIND = "change-host-fingerprint";
const atomic = () => createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
const factsOf = (record) => ({ nodeId: record.nodeId, watched: record.watched, fingerprint: record.fingerprint });
const LATER = "2031-01-01T00:00:00.000Z";

test("the stored fingerprint of the v2 home loads through its sink kind with every key of the record", () => {
  const stored = atomic().readKind(KIND, FILE);
  assert.equal(stored.status, "ok");
  assert.equal(stored.value.v, ON_DISK_VERSION);
  assert.deepEqual(Object.keys(stored.value), ["v", "nodeId", "fingerprint", "watched", "readAt"]);
  assert.match(stored.value.nodeId, /^R_[A-Za-z0-9_-]+$/);
  assert.match(stored.value.fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(new Date(stored.value.readAt).toISOString(), stored.value.readAt);
});

test("the current doctor logic reads the frozen record as the same rules and leaves the file alone", async () => {
  const before = readFileSync(FILE);
  const record = JSON.parse(before);
  const result = await reconcile({ facts: factsOf(record), atomic: atomic(), path: FILE, readAt: LATER, acceptRules: false });
  assert.equal(result.level, "ok");
  assert.match(result.message, /the same as the one Calmer stored$/);
  assert.equal(readFileSync(FILE).equals(before), true);
});

test("the current doctor logic reads the frozen record against changed rules as a question and leaves the file alone", async () => {
  const before = readFileSync(FILE);
  const record = JSON.parse(before);
  const changed = { ...factsOf(record), fingerprint: "0".repeat(64), watched: { ...record.watched, requiredChecks: ["build", "lint"] } };
  const result = await reconcile({ facts: changed, atomic: atomic(), path: FILE, readAt: LATER, acceptRules: false });
  assert.equal(result.level, "warn");
  assert.match(result.message, /lint/);
  assert.match(result.message, /calmer doctor --accept-rules/);
  assert.equal(readFileSync(FILE).equals(before), true);
});
