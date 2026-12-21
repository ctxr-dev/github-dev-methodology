import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runMain } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { RELEASE_RECORD, describeCommit } from "./fingerprint.mjs";
import { dirtyPaths, repoRoot, resolveCommit } from "./git.mjs";
import { LOCK_WAIT_MS, withRecordLock } from "./record-lock.mjs";
import { accountHome, repoStateDir } from "./state.mjs";
import { RECORD_VERSION, SECTION_NAMES, entryShapeProblems, verify } from "./verify.mjs";

const USAGE = "usage: node tests/tools/gate/record.mjs --release";

export const recordPath = (state, fingerprint) => join(state, "evidence", `${fingerprint}.json`);

export function refuseRunner(env) {
  if (env.CI || env.GITHUB_ACTIONS) throw new GateError("a CI runner never writes or vouches for a record: run this on the dev machine");
}

export function refuseInsideTest(env) {
  if (env.NODE_TEST_CONTEXT) throw new GateError("the evidence record is never written from inside a test");
}

export function refuseDirtyTree(cwd) {
  const dirty = dirtyPaths(cwd).filter((path) => path !== RELEASE_RECORD);
  if (dirty.length === 0) return;
  const shown = dirty.slice(0, 10).map((path) => `  ${path}`).join("\n");
  throw new GateError(`the working tree is not clean outside ${RELEASE_RECORD} (${dirty.length}): commit or remove these first\n${shown}`);
}

export function readRecord(state, fingerprint) {
  const path = recordPath(state, fingerprint);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new GateError(`${path} is not valid JSON`);
  }
}

function refuseBadEntries(section, entries) {
  const problems = Array.isArray(entries) ? entries.flatMap(entryShapeProblems) : ["entries must be a list"];
  if (problems.length > 0) throw new GateError(`${section}: ${problems.join("; ")}`);
}

function orderedRecord(fields, sections) {
  const ordered = { ...fields };
  for (const name of SECTION_NAMES) if (sections[name] !== undefined) ordered[name] = sections[name];
  return ordered;
}

function writeAtomically(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, path);
}

const LEFTOVER = /\.json\.(\d+)\.tmp$/;

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

function removeLeftovers(directory) {
  for (const name of readdirSync(directory)) {
    const pid = LEFTOVER.exec(name)?.[1];
    if (pid !== undefined && !isRunning(Number(pid))) rmSync(join(directory, name), { force: true });
  }
}

export function writeSection({
  cwd, commit, state, section, entries, env = process.env, now = new Date(),
  runtime = { node: process.versions.node, os: process.platform, arch: process.arch }, lockWaitMs = LOCK_WAIT_MS,
}) {
  refuseRunner(env);
  refuseInsideTest(env);
  if (!SECTION_NAMES.includes(section)) throw new GateError(`unknown record section "${section}"`);
  refuseBadEntries(section, entries);
  refuseDirtyTree(cwd);
  const { fingerprint, gateDigest } = describeCommit(cwd, commit);
  const fields = { v: RECORD_VERSION, fingerprint, gateDigest, at: now.toISOString(), ...runtime };
  const path = recordPath(state, fingerprint);
  withRecordLock(`${path}.lock`, () => {
    removeLeftovers(dirname(path));
    const current = readRecord(state, fingerprint);
    const sections = Object.fromEntries(SECTION_NAMES.map((name) => [name, current?.[name]]));
    sections[section] = entries;
    writeAtomically(path, `${JSON.stringify(orderedRecord(fields, sections), null, 2)}\n`);
  }, lockWaitMs);
  return { path, fingerprint, gateDigest };
}

export function writeRelease({ cwd, state, env = process.env }) {
  refuseRunner(env);
  refuseInsideTest(env);
  refuseDirtyTree(cwd);
  const { fingerprint, gateDigest } = describeCommit(cwd, resolveCommit(cwd, "HEAD"));
  const record = readRecord(state, fingerprint);
  if (record === null) throw new GateError(`no record covers the release tree ${fingerprint.slice(0, 12)}: run npm run check first`);
  const { ok, problems } = verify({ record, fingerprint, gateDigest, release: true });
  if (!ok) throw new GateError(`the record does not verify for a release:\n${problems.map((line) => `  ${line}`).join("\n")}`);
  const target = join(cwd, RELEASE_RECORD);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(recordPath(state, fingerprint), target);
  return target;
}

export async function main(argv, io) {
  if (argv.length !== 1 || argv[0] !== "--release") {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const cwd = repoRoot(io.cwd);
  const state = repoStateDir(cwd, accountHome(io.env));
  io.out(`wrote ${writeRelease({ cwd, state, env: io.env })}\n`);
  return EXIT.ok;
}

await runMain(import.meta.url, main);
