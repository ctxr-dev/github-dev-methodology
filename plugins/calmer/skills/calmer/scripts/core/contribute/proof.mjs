import { randomBytes } from "node:crypto";
import { join } from "node:path";

export const PROOF_VERSION = 3;
const SCRATCH_BYTES = 8;
const TEST_FILE = /^tests\/.+\.test\.(?:mjs|cjs|js)$/;
const ANY_TEST_FILE = /\.test\.(?:mjs|cjs|js)$/;
const TEST_SIDE = /^tests\//;
const DOCS = /^docs\/|\.md$/;
const PATH_CHUNK = 100;
const TEST_COUNT = /^(?:# |ℹ )(tests|pass|fail) (\d+)$/gm;
const firstLine = (text) => String(text ?? "").trim().split("\n")[0];

const proofError = (message) => Object.assign(new Error(`calmer: ${message}`), { name: "ProofError" });

function outcomeOf({ code, output }) {
  const counts = { tests: 0, pass: 0, fail: 0 };
  for (const [, name, value] of String(output).matchAll(TEST_COUNT)) counts[name] = Number(value);
  const outcome = code === null || counts.tests === 0 ? "broken" : code === 0 && counts.fail === 0 ? "passed" : "failed";
  const exit = code ?? "none";
  const line = outcome === "broken" ? `no test result (exit ${exit})` : `${outcome}: ${outcome === "failed" ? counts.fail : counts.pass} of ${counts.tests} tests (exit ${exit})`;
  return { outcome, status: code, ...counts, line };
}

function checked(done, what) {
  if (done.status !== 0) throw proofError(`git could not ${what}: ${firstLine(done.stderr)}`);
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

const chunks = (items) => Array.from({ length: Math.ceil(items.length / PATH_CHUNK) }, (_, index) => items.slice(index * PATH_CHUNK, (index + 1) * PATH_CHUNK));

function readIndex({ git, cwd, sha, index, keep }) {
  const options = { env: { GIT_INDEX_FILE: index } };
  checked(git.run(cwd, ["read-tree", sha], options), `read the tree of ${sha}`);
  const listed = git.run(cwd, ["ls-files", "-z"], options);
  checked(listed, `list the files of ${sha}`);
  const strange = listed.stdout.split("\0").filter((path) => ANY_TEST_FILE.test(path) && !keep.includes(path));
  for (const part of chunks(strange)) checked(git.run(cwd, ["update-index", "--force-remove", "--", ...part], options), "leave out the other test files");
}

function checkOut({ git, cwd, index, dir, paths = null }) {
  const options = { env: { GIT_INDEX_FILE: index } };
  if (paths === null) {
    checked(git.run(cwd, ["checkout-index", "-a", "-f", `--prefix=${dir}/`], options), "export the tree");
    return;
  }
  for (const part of chunks(paths)) checked(git.run(cwd, ["checkout-index", "-f", `--prefix=${dir}/`, "--", ...part], options), "export the test files");
}

function layout(git, cwd, scratch) {
  checked(git.run(cwd, ["init", "-q", scratch]), "make the proof folder");
  return { base: join(scratch, "base"), head: join(scratch, "head"), baseIndex: join(scratch, ".git", "index-base"), headIndex: join(scratch, ".git", "index-head") };
}

const refused = (verdict, tests, command, found) => ({ ok: false, verdict, tests, command, ...found });

function proveExports({ git, cwd, base, head, added, tests, command, scratch, nodeTest }) {
  const where = layout(git, cwd, scratch);
  readIndex({ git, cwd, sha: base, index: where.baseIndex, keep: tests });
  readIndex({ git, cwd, sha: head, index: where.headIndex, keep: tests });
  checkOut({ git, cwd, index: where.baseIndex, dir: where.base });
  checkOut({ git, cwd, index: where.headIndex, dir: where.head });
  checkOut({ git, cwd, index: where.headIndex, dir: where.base, paths: added.filter((path) => TEST_SIDE.test(path)) });
  const red = outcomeOf(nodeTest(where.base));
  if (red.outcome !== "failed") return refused(red.outcome === "passed" ? "base-passes" : "base-broken", tests, command, { red });
  const green = outcomeOf(nodeTest(where.head));
  if (green.outcome !== "passed") return refused(green.outcome === "failed" ? "head-fails" : "head-broken", tests, command, { red, green });
  return { ok: true, verdict: "proven", tests, command, red, green };
}

export function runProof({ git, cwd, base, head, home, nodeTest, removeTree }) {
  const changed = changedPaths({ git, cwd, base, head });
  const added = changed.filter((entry) => entry.status !== "D").map((entry) => entry.path);
  const tests = added.filter((path) => TEST_FILE.test(path)).sort();
  if (changed.length === 0) return refused("no-change", [], null, {});
  if (tests.length === 0) return changed.every(({ path }) => DOCS.test(path)) ? { ok: true, verdict: "docs-only", tests: [], command: null } : refused("no-test", [], null, {});
  const scratch = join(home, "contrib", "proof", randomBytes(SCRATCH_BYTES).toString("hex"));
  try {
    return proveExports({ git, cwd, base, head, added, tests, command: `node --test ${tests.join(" ")}`, scratch, nodeTest });
  } finally {
    removeTree(scratch);
  }
}
