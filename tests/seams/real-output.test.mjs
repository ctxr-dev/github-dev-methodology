import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/core-seams.mjs";
import { REPO_ROOT, tmpDir } from "./lib/tmp.mjs";

const FIXTURES = "tests/fixtures/contracts";
const MANIFEST = "plugins/calmer/skills/calmer/assets/data/secrets/manifest.json";
const realOutput = checks.find((check) => check.name === "core-seams real command output is an envelope");

const EMITTERS = [
  ["init --menu --json", "init-menu.schema.json"],
  ["init --categories pull-requests --questions --json", "init-questions.schema.json"],
  ["block record", "block-record.schema.json"],
  ["secrets-allow", "secrets-allow.schema.json"],
  ["push record", "push-record.schema.json"],
  ["cleared push record", "push-record.schema.json"],
  ["pattern data manifest", "manifest.schema.json"],
];

function rootCopy(t) {
  const root = tmpDir(t, "real-output-");
  cpSync(join(REPO_ROOT, FIXTURES), join(root, FIXTURES), { recursive: true });
  cpSync(join(REPO_ROOT, MANIFEST), join(root, MANIFEST), { recursive: true });
  return root;
}

function demandMissingField(root, schema) {
  const file = join(root, FIXTURES, "schemas", schema);
  const value = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...value, required: [...value.required, "fieldTheEmitterNeverWrites"] }));
}

test("the real output of every frozen emitter validates against its frozen schema", async (t) => {
  assert.deepEqual(await realOutput.run(rootCopy(t)), []);
});

for (const [label, schema] of EMITTERS) {
  test(`a schema that the real output of ${label} no longer meets is named with that output`, async (t) => {
    const root = rootCopy(t);
    demandMissingField(root, schema);
    const problems = await realOutput.run(root);
    assert.ok(problems.includes(`${label}: fieldTheEmitterNeverWrites is missing`), problems.join("\n"));
    const others = EMITTERS.filter(([name, file]) => file !== schema).map(([name]) => name);
    for (const name of others) assert.ok(!problems.some((problem) => problem.startsWith(`${name}:`)), name);
  });
}

test("a missing schema file and a missing manifest are reported and nothing throws", async (t) => {
  const root = rootCopy(t);
  rmSync(join(root, FIXTURES, "schemas", "block-record.schema.json"));
  rmSync(join(root, MANIFEST));
  const problems = await realOutput.run(root);
  assert.ok(problems.includes("block record: the schema block-record.schema.json is missing"), problems.join("\n"));
  assert.ok(problems.includes("pattern data manifest: the file assets/data/secrets/manifest.json is missing"), problems.join("\n"));
});
