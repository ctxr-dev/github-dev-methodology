import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { describeCommit } from "../tools/gate/fingerprint.mjs";
import { CHECK_STEPS, CLIENTS, MATRIX_LEGS, SECTION_NAMES } from "../tools/gate/verify.mjs";
import { EXIT, main } from "../tools/release/integrity.mjs";
import { matrixSection } from "./lib/matrix-section.mjs";
import { commitAll, gitIn, makeRepo } from "./lib/repo.mjs";
import { writeFiles } from "./lib/tmp.mjs";

const passing = (name) => ({ name, total: 4, failed: 0, skipped: 0 });

const completeRecord = ({ fingerprint, gateDigest }, overrides = {}) => ({
  v: 1,
  fingerprint,
  gateDigest,
  at: "2026-11-30T10:00:00.000Z",
  node: "22.22.3",
  os: "linux",
  arch: "arm64",
  check: CHECK_STEPS.map(passing),
  matrix: matrixSection(),
  "e2e-live": [passing("live")],
  "e2e-clients": CLIENTS.map(passing),
  evals: CLIENTS.map(passing),
  ...overrides,
});

const TREE = {
  "package.json": `${JSON.stringify({ name: "fixture", version: "2.0.0", scripts: { test: "node --test" } })}\n`,
  "openspec/ownership/process-tooling.json": `${JSON.stringify({ prefixes: ["tests/tools/gate"] })}\n`,
  "src/app.mjs": "export const answer = 42;\n",
};

function releaseRepo(t, overrides = {}) {
  const root = makeRepo(t, TREE);
  const described = describeCommit(root, gitIn(root, "rev-parse", "HEAD"));
  writeFiles(root, { "evidence/release.json": `${JSON.stringify(completeRecord(described, overrides), null, 2)}\n` });
  commitAll(root, "the release record");
  return root;
}

async function verifyRecord(root) {
  const io = bufferIo({ cwd: root });
  const code = await main(["--record"], io);
  return { code, out: io.stdout(), err: io.stderr() };
}

const recordText = (root) => readFileSync(join(root, "evidence/release.json"), "utf8");

test("C133: a record that covers the tree of the tag passes, and the run writes nothing", async (t) => {
  const root = releaseRepo(t);
  const head = gitIn(root, "rev-parse", "HEAD");
  const before = recordText(root);
  assert.deepEqual(await verifyRecord(root), { code: EXIT.ok, out: "ok: release record\n", err: "" });
  assert.equal(gitIn(root, "status", "--porcelain"), "");
  assert.equal(gitIn(root, "rev-parse", "HEAD"), head);
  assert.equal(recordText(root), before);
});

test("C133: a tag whose tree is not the tree of the record fails with the difference and writes nothing", async (t) => {
  const root = releaseRepo(t);
  writeFiles(root, { "src/app.mjs": "export const answer = 43;\n" });
  commitAll(root, "a change after the record");
  const before = recordText(root);
  const result = await verifyRecord(root);
  assert.equal(result.code, EXIT.findings);
  assert.equal(result.out, "");
  assert.match(result.err, /the record is for another tree: its fingerprint differs/);
  assert.equal(recordText(root), before);
  assert.equal(gitIn(root, "status", "--porcelain"), "");
});

test("C133: every one of the five sections must be in the record", async (t) => {
  for (const section of SECTION_NAMES) {
    const root = releaseRepo(t, { [section]: undefined });
    const result = await verifyRecord(root);
    assert.equal(result.code, EXIT.findings, section);
    assert.match(result.err, new RegExp(`${section}: no section in the record`), section);
  }
});

test("C133: a section with a skipped test, a missing matrix leg and an old Node each fail", async (t) => {
  const skipped = await verifyRecord(releaseRepo(t, { evals: CLIENTS.map((name, index) => ({ name, total: 4, failed: 0, skipped: index === 0 ? 1 : 0 })) }));
  assert.equal(skipped.code, EXIT.findings);
  assert.match(skipped.err, /evals: .*1 skipped/);
  const leg = MATRIX_LEGS.at(-1);
  const oneLeg = await verifyRecord(releaseRepo(t, { matrix: MATRIX_LEGS.filter((name) => name !== leg).map(passing) }));
  assert.match(oneLeg.err, new RegExp(`matrix: ${leg} is missing`));
  const old = await verifyRecord(releaseRepo(t, { node: "20.0.0" }));
  assert.match(old.err, /the record ran on Node 20\.0\.0, below 22\.22\.3/);
});

test("C133: the record is read from the commit of the tag and not from the working tree", async (t) => {
  const root = releaseRepo(t);
  writeFiles(root, { "evidence/release.json": "{}\n" });
  assert.equal((await verifyRecord(root)).code, EXIT.ok);
});

test("C133: a tag with no record in its tree exits 3 and a tree with no gate files exits 1", async (t) => {
  const bare = makeRepo(t, TREE);
  const missing = await verifyRecord(bare);
  assert.equal(missing.code, EXIT.unreadable);
  assert.match(missing.err, /evidence\/release\.json is not in the tree of [0-9a-f]{12}/);
  const noGate = releaseRepo(t);
  gitIn(noGate, "rm", "-q", "openspec/ownership/process-tooling.json");
  commitAll(noGate, "drop the ownership file");
  const result = await verifyRecord(noGate);
  assert.equal(result.code, 1);
  assert.match(result.err, /openspec\/ownership\/process-tooling\.json is missing/);
});
