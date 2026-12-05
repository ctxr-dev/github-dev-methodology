import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checks, mappingProblems, tableProblems } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/change-host.mjs";
import { REPO } from "../tools/classify-operations.mjs";

const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const GUARD = `${SCRIPTS}/providers/github/guard`;
const MAPPING = `${SCRIPTS}/providers/github/mapping.json`;
const LOCK_REASONS = [`${SCRIPTS}/core/authority/lock-reasons.mjs`, `${SCRIPTS}/core/authority/reason-text.mjs`, `${SCRIPTS}/core/launcher-contract.mjs`];
const FILES = [`${GUARD}/classes.json`, `${GUARD}/operations.json`, `${GUARD}/classify.mjs`, `${GUARD}/dump.mjs`, ...LOCK_REASONS, "tests/tools/classify-operations.mjs", MAPPING, "tests/fixtures/change-host/dump/operations-dump.json", "tests/fixtures/change-host/dump/enums.json"];

function copyOf(t, change = {}) {
  const root = mkdtempSync(join(tmpdir(), "change-host-release-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of FILES) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    cpSync(join(REPO, file), join(root, file));
  }
  for (const [file, edit] of Object.entries(change)) writeFileSync(join(root, file), edit(readFileSync(join(root, file), "utf8")));
  return root;
}

test("both checks pass on this repository and are named for the release run", async () => {
  assert.deepEqual(checks.map((check) => check.name), ["change-host operation table is current", "change-host mapping covers the schema enums"]);
  for (const check of checks) assert.deepEqual(await check.run(REPO), [], check.name);
});

test("a changed class in the committed table is stale and names the fix", async (t) => {
  const root = copyOf(t, { [`${GUARD}/operations.json`]: (text) => text.replace('"class":"merge"', '"class":"other"') });
  assert.match((await tableProblems(root))[0], /operations\.json is stale: run node tests\/tools\/classify-operations\.mjs write/);
});

test("a hand row that no longer names a dump operation and a dump operation with no row both fail", async (t) => {
  const removedRow = copyOf(t, { [`${GUARD}/classes.json`]: (text) => text.replace('"mergePullRequest",', "") });
  assert.ok((await tableProblems(removedRow)).some((line) => line.includes("graphql mergePullRequest") && /needs an exact row/.test(line)));
  const ghost = copyOf(t, { [`${GUARD}/classes.json`]: (text) => text.replace('"mergePullRequest"', '"mergePullRequest", "mergeEverythingNow"') });
  assert.ok((await tableProblems(ghost)).some((line) => line.includes("mergeEverythingNow") && /does not hold/.test(line)));
});

test("a value the dump holds and the mapping lacks, and one the mapping adds, both fail by name", (t) => {
  const lacking = copyOf(t, { [MAPPING]: (text) => text.replace(', "UNSTABLE": "unstable"', "") });
  assert.ok(mappingProblems(lacking).includes(`${MAPPING} does not map MergeStateStatus UNSTABLE`));
  const adding = copyOf(t, { [MAPPING]: (text) => text.replace('"UNKNOWN": "unknown"', '"UNKNOWN": "unknown", "MADE_UP": "clean"') });
  assert.ok(mappingProblems(adding).includes(`${MAPPING} maps MergeStateStatus MADE_UP, which the schema dump does not hold`));
});

test("a mapping group for an unknown enum and a dump enum with no group both fail", (t) => {
  const unknown = copyOf(t, { [MAPPING]: (text) => text.replace('"MergeQueueEntryState": {', '"NoSuchEnum": {"to": "x", "values": {}}, "MergeQueueEntryState": {') });
  assert.ok(mappingProblems(unknown).some((line) => /maps NoSuchEnum, which is not an enum/.test(line)));
  const dropped = copyOf(t, { "tests/fixtures/change-host/dump/enums.json": (text) => text.replace('"MergeQueueEntryState": [', '"MergeQueueEntryState": [], "NewEnum": [') });
  assert.ok(mappingProblems(dropped).some((line) => line.includes("no group for the enum NewEnum")));
});
