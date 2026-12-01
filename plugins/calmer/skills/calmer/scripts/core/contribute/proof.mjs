import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanPath } from "../exec.mjs";

export const PROOF_VERSION = 2;
const KEPT_VARIABLES = Object.freeze(["PATH", "LANG", "LC_ALL", "TZ"]);
const RUN_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_BUFFER = 64 * 1024 * 1024;
const TEST_FILE = /^tests\/.+\.test\.(?:mjs|cjs|js)$/;
const TEST_SIDE = /^tests\//;
const DOCS = /^docs\/|\.md$/;
const PATH_CHUNK = 100;
const TAP_COUNT = /^# (tests|pass|fail) (\d+)$/gm;
const firstLine = (text) => String(text ?? "").trim().split("\n")[0];

export class ProofError extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "ProofError";
  }
}

export function proofEnv(env, home) {
  const kept = {};
  for (const name of KEPT_VARIABLES) if (typeof env[name] === "string") kept[name] = name === "PATH" ? cleanPath(env[name]) : env[name];
  return { ...kept, HOME: home };
}

export function runNodeTests({ dir, files, home, env = process.env }) {
  const result = spawnSync(process.execPath, ["--test", "--test-reporter=tap", ...files], { cwd: dir, env: proofEnv(env, home), encoding: "utf8", timeout: RUN_TIMEOUT_MS, maxBuffer: MAX_BUFFER });
  return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

function outcomeOf({ status, output }) {
  const counts = { tests: 0, pass: 0, fail: 0 };
  for (const [, name, value] of String(output).matchAll(TAP_COUNT)) counts[name] = Number(value);
  const outcome = status === null || counts.tests === 0 ? "broken" : status === 0 && counts.fail === 0 ? "passed" : "failed";
  const exit = status ?? "none";
  const line = outcome === "broken" ? `no test result (exit ${exit})` : `${outcome}: ${outcome === "failed" ? counts.fail : counts.pass} of ${counts.tests} tests (exit ${exit})`;
  return { outcome, status, ...counts, line };
}

function checked(done, what) {
  if (done.status !== 0) throw new ProofError(`git could not ${what}: ${firstLine(done.stderr)}`);
}

function parseStatus(stdout) {
  const parts = stdout.split("\0").filter((part) => part !== "");
  const changed = [];
  for (let index = 0; index + 1 < parts.length; index += 2) changed.push({ status: parts[index], path: parts[index + 1] });
  return changed;
}

export function changedPaths({ git, cwd, base, head }) {
  const done = git.run(cwd, ["diff", "--name-status", "--no-renames", "-z", `${base}...${head}`]);
  checked(done, "list the changed files");
  return parseStatus(done.stdout);
}

export function diffSize({ git, cwd, base, head }) {
  const done = git.run(cwd, ["diff", "--numstat", "--no-renames", "-z", `${base}...${head}`]);
  checked(done, "count the changed lines");
  const rows = done.stdout.split("\0").filter((row) => row !== "").map((row) => row.split("\t"));
  const lines = rows.reduce((sum, [added, deleted]) => sum + (Number(added) || 0) + (Number(deleted) || 0), 0);
  return { lines, files: rows.length };
}

function readIndex({ git, cwd, sha, index }) {
  checked(git.run(cwd, ["read-tree", sha], { env: { GIT_INDEX_FILE: index } }), `read the tree of ${sha}`);
}

function checkOut({ git, cwd, index, dir, paths = null }) {
  const options = { env: { GIT_INDEX_FILE: index } };
  if (paths === null) {
    checked(git.run(cwd, ["checkout-index", "-a", "-f", `--prefix=${dir}/`], options), "export the tree");
    return;
  }
  for (let from = 0; from < paths.length; from += PATH_CHUNK) {
    checked(git.run(cwd, ["checkout-index", "-f", `--prefix=${dir}/`, "--", ...paths.slice(from, from + PATH_CHUNK)], options), "export the test files");
  }
}

function layout(scratch) {
  const dirs = { base: join(scratch, "base"), head: join(scratch, "head"), home: join(scratch, "home") };
  for (const dir of Object.values(dirs)) mkdirSync(dir);
  return { ...dirs, baseIndex: join(scratch, "index-base"), headIndex: join(scratch, "index-head") };
}

const refused = (verdict, tests, command, found) => ({ ok: false, verdict, tests, command, ...found });

function proveExports({ git, cwd, base, head, added, tests, command, scratch, run, env }) {
  const where = layout(scratch);
  readIndex({ git, cwd, sha: base, index: where.baseIndex });
  readIndex({ git, cwd, sha: head, index: where.headIndex });
  checkOut({ git, cwd, index: where.baseIndex, dir: where.base });
  checkOut({ git, cwd, index: where.headIndex, dir: where.head });
  checkOut({ git, cwd, index: where.headIndex, dir: where.base, paths: added.filter((path) => TEST_SIDE.test(path)) });
  const red = outcomeOf(run({ dir: where.base, files: tests, home: where.home, env }));
  if (red.outcome !== "failed") return refused(red.outcome === "passed" ? "base-passes" : "base-broken", tests, command, { red });
  const green = outcomeOf(run({ dir: where.head, files: tests, home: where.home, env }));
  if (green.outcome !== "passed") return refused(green.outcome === "failed" ? "head-fails" : "head-broken", tests, command, { red, green });
  return { ok: true, verdict: "proven", tests, command, red, green };
}

export function runProof({ git, cwd, base, head, tempRoot = tmpdir(), run = runNodeTests, env = process.env }) {
  const changed = changedPaths({ git, cwd, base, head });
  const added = changed.filter((entry) => entry.status !== "D").map((entry) => entry.path);
  const tests = added.filter((path) => TEST_FILE.test(path)).sort();
  if (changed.length === 0) return refused("no-change", [], null, {});
  if (tests.length === 0) return changed.every(({ path }) => DOCS.test(path)) ? { ok: true, verdict: "docs-only", tests: [], command: null } : refused("no-test", [], null, {});
  const scratch = mkdtempSync(join(tempRoot, "calmer-proof-"));
  try {
    return proveExports({ git, cwd, base, head, added, tests, command: `node --test ${tests.join(" ")}`, scratch, run, env });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
