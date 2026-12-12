import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { describeCommit } from "../tools/gate/fingerprint.mjs";
import { readRecord, recordPath, writeSection } from "../tools/gate/record.mjs";
import { SECTION_NAMES } from "../tools/gate/verify.mjs";
import { makeRepo, tempDir } from "./helpers.mjs";

const WRITER = join(import.meta.dirname, "record-writer.mjs");
const TRIALS = 20;

const fingerprintOf = (repo) => describeCommit(repo.root, repo.head()).fingerprint;
const lockOf = (repo) => `${recordPath(repo.state, fingerprintOf(repo))}.lock`;
const heldLock = (repo) => {
  const lock = lockOf(repo);
  mkdirSync(dirname(lock), { recursive: true });
  writeFileSync(lock, "");
  return lock;
};
const firstOutput = (child) => new Promise((resolve) => child.stdout.once("data", resolve));
const closed = (child) => new Promise((resolve) => child.on("close", resolve));

const writeCheck = (repo, extra = {}) => writeSection({
  cwd: repo.root, commit: repo.head(), state: repo.state, section: "check", entries: [{ name: "check", total: 1, failed: 0, skipped: 0 }], env: {}, ...extra,
});

async function writeEverySectionAtOnce(repo) {
  const state = tempDir("gate-race-");
  const barrier = join(state, "go");
  const writers = SECTION_NAMES.map((section) => {
    const child = spawn(process.execPath, [WRITER, repo.root, repo.head(), state, section, barrier]);
    child.stderr.on("data", (chunk) => process.stderr.write(chunk));
    return { child, ready: firstOutput(child), done: closed(child) };
  });
  await Promise.all(writers.map(({ ready }) => ready));
  writeFileSync(barrier, "");
  const statuses = await Promise.all(writers.map(({ done }) => done));
  return { state, statuses };
}

test("five commands that write their sections of one record at the same moment keep every section", async () => {
  const repo = makeRepo();
  const fingerprint = fingerprintOf(repo);
  const lost = [];
  for (let trial = 0; trial < TRIALS; trial += 1) {
    const { state, statuses } = await writeEverySectionAtOnce(repo);
    assert.deepEqual(statuses, SECTION_NAMES.map(() => 0));
    const kept = SECTION_NAMES.filter((name) => readRecord(state, fingerprint)?.[name] !== undefined);
    if (kept.length !== SECTION_NAMES.length) lost.push({ trial, kept });
  }
  assert.deepEqual(lost, []);
});

test("a writer that finds the record locked fails after its wait, names the lock, writes nothing and leaves the lock", () => {
  const repo = makeRepo();
  const lock = heldLock(repo);
  assert.throws(
    () => writeCheck(repo, { lockWaitMs: 30 }),
    (error) => /another command is writing the record/.test(error.message) && error.message.includes(lock),
  );
  assert.equal(existsSync(recordPath(repo.state, fingerprintOf(repo))), false);
  assert.equal(existsSync(lock), true);
});

test("a writer waits for a lock that its holder releases within the wait and then writes", async () => {
  const repo = makeRepo();
  const lock = lockOf(repo);
  const holder = spawn(process.execPath, ["--input-type=module", "-e", [
    'import { mkdirSync, rmSync, writeFileSync } from "node:fs";',
    'import { dirname } from "node:path";',
    `mkdirSync(dirname(${JSON.stringify(lock)}), { recursive: true });`,
    `writeFileSync(${JSON.stringify(lock)}, "");`,
    'process.stdout.write("held\\n");',
    `setTimeout(() => rmSync(${JSON.stringify(lock)}), 300);`,
  ].join("\n")]);
  const released = closed(holder);
  await firstOutput(holder);
  const started = Date.now();
  const { path } = writeCheck(repo, { lockWaitMs: 20_000 });
  assert.ok(Date.now() - started >= 200);
  await released;
  assert.equal(existsSync(path), true);
  assert.equal(existsSync(lock), false);
});

test("the lock is released after a write and after a write that fails inside it", () => {
  const repo = makeRepo();
  const lock = lockOf(repo);
  const { path } = writeCheck(repo);
  assert.equal(existsSync(lock), false);
  rmSync(path);
  mkdirSync(path);
  assert.throws(() => writeCheck(repo), /is not valid JSON/);
  assert.equal(existsSync(lock), false);
});
