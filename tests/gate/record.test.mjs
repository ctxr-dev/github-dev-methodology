import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { describeCommit } from "../tools/gate/fingerprint.mjs";
import { readRecord, recordPath, writeRelease, writeSection } from "../tools/gate/record.mjs";
import { CHECK_STEPS, CLIENTS, MATRIX_ENTRIES, SECTION_NAMES, verify } from "../tools/gate/verify.mjs";
import { makeRepo, put } from "./helpers.mjs";

const passing = (name) => ({ name, total: 4, failed: 0, skipped: 0 });
const SECTIONS = {
  check: CHECK_STEPS.map(passing),
  matrix: MATRIX_ENTRIES.map(passing),
  "e2e-live": [passing("live")],
  "e2e-clients": CLIENTS.map(passing),
  evals: CLIENTS.map(passing),
};

const write = (repo, section, entries = SECTIONS[section], extra = {}) => writeSection({
  cwd: repo.root, commit: repo.head(), state: repo.state, section, entries, env: {}, ...extra,
});

const fingerprintOf = (repo) => describeCommit(repo.root, repo.head()).fingerprint;

test("a section is written to <state>/evidence/<fingerprint>.json with the record fields", () => {
  const repo = makeRepo();
  const { path, fingerprint } = write(repo, "check", undefined, { now: new Date("2026-11-30T10:00:00Z") });
  assert.equal(path, join(repo.state, "evidence", `${fingerprint}.json`));
  const record = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(Object.keys(record), ["v", "fingerprint", "gateDigest", "at", "node", "os", "arch", "check"]);
  assert.equal(record.at, "2026-11-30T10:00:00.000Z");
  assert.equal(record.fingerprint, fingerprintOf(repo));
  assert.deepEqual(verify({ record, fingerprint, gateDigest: record.gateDigest }), { ok: true, problems: [] });
});

test("sections of other commands are kept and a rerun replaces only its own", () => {
  const repo = makeRepo();
  write(repo, "check");
  write(repo, "evals");
  const partial = readRecord(repo.state, fingerprintOf(repo));
  assert.deepEqual(Object.keys(partial).slice(-2), ["check", "evals"]);
  write(repo, "check", CHECK_STEPS.map((name) => ({ name, total: 9, failed: 0, skipped: 0 })));
  const rerun = readRecord(repo.state, fingerprintOf(repo));
  assert.equal(rerun.check[0].total, 9);
  assert.deepEqual(rerun.evals, SECTIONS.evals);
});

test("a record from a runner environment is refused and nothing is written", () => {
  const repo = makeRepo();
  for (const env of [{ CI: "true" }, { GITHUB_ACTIONS: "true" }]) {
    assert.throws(() => write(repo, "check", undefined, { env }), /CI runner never writes/);
  }
  assert.equal(existsSync(join(repo.state, "evidence")), false);
});

test("the record is never written from inside a test", () => {
  const repo = makeRepo();
  assert.throws(() => write(repo, "check", undefined, { env: { NODE_TEST_CONTEXT: "child-v8" } }), /inside a test/);
  assert.equal(existsSync(join(repo.state, "evidence")), false);
});

test("a write removes the temporary file of a writer that is gone and keeps the one of a writer that still runs", () => {
  const repo = makeRepo();
  const gone = spawnSync(process.execPath, ["-e", ""]).pid;
  const stale = `evidence/${fingerprintOf(repo)}.json.${gone}.tmp`;
  const running = `evidence/${"a".repeat(64)}.json.${process.pid}.tmp`;
  put(repo.state, stale, "{\"half\":");
  put(repo.state, running, "{\"half\":");
  write(repo, "check");
  assert.equal(existsSync(join(repo.state, stale)), false);
  assert.equal(existsSync(join(repo.state, running)), true);
});

test("a record from a dirty tree is refused, and so is any file under evidence/ but the release record", () => {
  const repo = makeRepo();
  put(repo.root, "src/app.mjs", "export const answer = 0;\n");
  assert.throws(() => write(repo, "check"), /not clean outside evidence\/release\.json[\s\S]*src\/app\.mjs/);
  put(repo.root, "src/app.mjs", "export const answer = 42;\n");
  put(repo.root, "src/new.mjs", "export {};\n");
  assert.throws(() => write(repo, "check"), /src\/new\.mjs/);
  put(repo.root, "src/new.mjs", "export {};\n", 0o644);
  repo.commit("add");
  put(repo.root, "evidence/release.json", "{}\n");
  assert.ok(write(repo, "check").path);
  put(repo.root, "evidence/notes.md", "kept out of the fingerprint by mistake\n");
  assert.throws(() => write(repo, "check"), /not clean[\s\S]*evidence\/notes\.md/);
});

test("malformed entries and unknown sections are refused", () => {
  const repo = makeRepo();
  assert.throws(() => write(repo, "check", [{ name: "unit", total: "4", failed: 0, skipped: 0 }]), /must be counts/);
  assert.throws(() => write(repo, "check", [{ total: 1, failed: 0, skipped: 0 }]), /has no name/);
  assert.throws(() => write(repo, "lint", []), /unknown record section "lint"/);
  assert.equal(existsSync(join(repo.state, "evidence")), false);
});

test("a record is found by the fingerprint of the tree: a new commit has none (a stale record)", () => {
  const repo = makeRepo();
  write(repo, "check");
  assert.ok(readRecord(repo.state, fingerprintOf(repo)));
  put(repo.root, "src/app.mjs", "export const answer = 43;\n");
  repo.commit("edit");
  assert.equal(readRecord(repo.state, fingerprintOf(repo)), null);
});

test("an unreadable record is an error, not a missing one", () => {
  const repo = makeRepo();
  put(repo.state, `evidence/${fingerprintOf(repo)}.json`, "{not json");
  assert.throws(() => readRecord(repo.state, fingerprintOf(repo)), /not valid JSON/);
});

test("--release copies the verified record into evidence/release.json, byte-equal", () => {
  const repo = makeRepo();
  for (const section of SECTION_NAMES) write(repo, section);
  const target = writeRelease({ cwd: repo.root, state: repo.state, env: {} });
  assert.equal(target, join(repo.root, "evidence", "release.json"));
  assert.equal(readFileSync(target, "utf8"), readFileSync(recordPath(repo.state, fingerprintOf(repo)), "utf8"));
});

test("--release writes nothing for a partial, a stale or a missing record", () => {
  const repo = makeRepo();
  assert.throws(() => writeRelease({ cwd: repo.root, state: repo.state, env: {} }), /no record covers the release tree/);
  write(repo, "check");
  assert.throws(() => writeRelease({ cwd: repo.root, state: repo.state, env: {} }), /matrix: no section/);
  for (const section of SECTION_NAMES) write(repo, section);
  put(repo.root, "src/app.mjs", "export const answer = 43;\n");
  repo.commit("edit after the record");
  assert.throws(() => writeRelease({ cwd: repo.root, state: repo.state, env: {} }), /no record covers/);
  assert.equal(existsSync(join(repo.root, "evidence", "release.json")), false);
});

test("npm run record -- --release works as a program: exit 0 on a verified record, 1 on a partial one, 64 on bad usage", () => {
  const repo = makeRepo();
  const run = (...args) => spawnSync(process.execPath, [join(repo.root, "tests/tools/gate/record.mjs"), ...args], {
    cwd: repo.root,
    encoding: "utf8",
    env: { PATH: process.env.PATH, GATE_ACCOUNT_HOME: repo.account },
  });
  assert.equal(run().status, 64);
  write(repo, "check");
  const partial = run("--release");
  assert.equal(partial.status, 1);
  assert.match(partial.stderr, /does not verify for a release/);
  for (const section of SECTION_NAMES) write(repo, section);
  const full = run("--release");
  assert.equal(full.status, 0, full.stderr);
  assert.ok(existsSync(join(repo.root, "evidence", "release.json")));
});

test("--release refuses a record whose e2e-live section is unavailable and writes nothing", () => {
  const repo = makeRepo();
  for (const section of SECTION_NAMES) write(repo, section);
  write(repo, "e2e-live", [{ name: "live scenarios", notRun: "unavailable: no token" }]);
  assert.throws(() => writeRelease({ cwd: repo.root, state: repo.state, env: {} }), /e2e-live: live scenarios: unavailable \(no token\)/);
  assert.equal(existsSync(join(repo.root, "evidence", "release.json")), false);
});
