import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { describeCommit } from "../tools/gate/fingerprint.mjs";
import { legEntry, main } from "../tools/gate/matrix.mjs";
import { readRecord } from "../tools/gate/record.mjs";
import { MATRIX_LEGS, sectionProblems } from "../tools/gate/verify.mjs";
import { makeRepo, put } from "./helpers.mjs";

const images = JSON.parse(readFileSync(new URL("../tools/gate/images.json", import.meta.url), "utf8"));
const LEG_KEYS = Object.keys(images.images);
const report = (over = {}) => ({
  node: "22.22.3", arch: "arm64", problems: [],
  steps: [{ name: "unit", total: 5, failed: 0, skipped: 0 }, { name: "e2e", total: 3, failed: 0, skipped: 0 }],
  ...over,
});

function fakeSpawn({ leg = () => report(), docker = { status: 0 }, guard = { status: 0 } } = {}) {
  const calls = [];
  const spawn = (command, args, options = {}) => {
    calls.push({ command, args, options });
    if (command === "docker" && args[0] === "info") return docker;
    if (command === "docker") return { status: 0, stdout: `${JSON.stringify(leg(args))}\n` };
    if (args.some((arg) => arg.endsWith("matrix-leg.mjs"))) return { status: 0, stdout: `${JSON.stringify(leg(args))}\n` };
    return guard;
  };
  return { calls, spawn };
}

const fakePack = () => ({ files: [{ path: "plugins/demo/keep.txt", sha256: "a".repeat(64) }], tarball: "unused", cleanup() {} });

const runMatrix = async (repo, deps = {}, env = {}) => {
  const io = bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account, ...env }, cwd: repo.root });
  const { spawn, calls } = deps.fake ?? fakeSpawn();
  const code = await main([], io, { spawn, pack: fakePack, ...deps.main });
  const { fingerprint } = describeCommit(repo.root, repo.head());
  return { code, io, calls, record: readRecord(repo.state, fingerprint) };
};

test("every leg of the matrix is run and the record holds one matrix entry for each", async () => {
  const repo = makeRepo();
  const { code, io, record } = await runMatrix(repo);
  assert.equal(code, 0, io.stderr());
  assert.deepEqual(record.matrix.map(({ name }) => name).slice(0, MATRIX_LEGS.length), MATRIX_LEGS);
  const entry = record.matrix.find(({ name }) => name === LEG_KEYS[0]);
  assert.deepEqual({ ...entry, image: undefined }, { name: LEG_KEYS[0], image: undefined, node: "22.22.3", arch: "arm64", total: 8, failed: 0, skipped: 0 });
  assert.match(entry.image, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(sectionProblems(record, "matrix", false), []);
});

test("the macOS leg runs from the exported commit with a fresh HOME and the account folder as a parameter", async () => {
  const repo = makeRepo();
  put(repo.root, "untracked.txt", "never committed\n");
  const { code, calls } = await runMatrix(repo);
  assert.equal(code, 1, "a dirty tree is refused");
  assert.equal(calls.length, 0);
  const clean = makeRepo();
  const { calls: cleanCalls } = await runMatrix(clean);
  const native = cleanCalls.find(({ args }) => args.some((arg) => arg.endsWith("matrix-leg.mjs")));
  assert.notEqual(native.options.env.HOME, process.env.HOME);
  assert.equal(native.options.env.GATE_ACCOUNT_HOME, clean.account);
  assert.notEqual(native.options.cwd, clean.root);
  assert.equal(existsSync(native.options.cwd), false, "the export is removed when the run ends");
  assert.equal(native.args.includes("--packed"), false);
});

test("a container leg is offline, read-only, non-root, pinned by digest and fed the archive on stdin", async () => {
  const repo = makeRepo();
  put(repo.root, "src/second.mjs", "export {};\n");
  repo.commit("second file");
  const { code, calls } = await runMatrix(repo);
  assert.equal(code, 0);
  const runs = calls.filter(({ command, args }) => command === "docker" && args[0] === "run");
  assert.equal(runs.length, LEG_KEYS.length);
  for (const [index, { args, options }] of runs.entries()) {
    const line = args.join(" ");
    for (const fragment of ["--network none", "--read-only", "--user node", "--platform linux/arm64", "--pids-limit 118"]) assert.ok(line.includes(fragment), `${fragment} missing: ${line}`);
    assert.ok(args.includes(images.images[LEG_KEYS[index]]));
    assert.match(args.at(-1), /node tests\/tools\/gate\/matrix-leg\.mjs --packed --test-concurrency 2$/);
    assert.ok(Buffer.isBuffer(options.input) && options.input.includes("src/second.mjs"));
  }
});

test("a skipped test in a leg fails the run and the record still lists the leg", async () => {
  const repo = makeRepo();
  const leg = () => report({ steps: [{ name: "unit", total: 5, failed: 0, skipped: 1 }, { name: "e2e", total: 3, failed: 0, skipped: 0 }] });
  const { code, io, record } = await runMatrix(repo, { fake: fakeSpawn({ leg }) });
  assert.equal(code, 1);
  assert.match(io.stderr(), /macos: 1 skipped/);
  assert.equal(record.matrix.find(({ name }) => name === "macos").skipped, 1);
});

test("a leg that ran no test fails the run", async () => {
  const repo = makeRepo();
  const leg = () => report({ steps: [{ name: "unit", total: 0, failed: 0, skipped: 0 }, { name: "e2e", total: 0, failed: 0, skipped: 0 }] });
  const { code, io } = await runMatrix(repo, { fake: fakeSpawn({ leg }) });
  assert.equal(code, 1);
  assert.match(io.stderr(), /ran no test/);
});

test("an unreachable Docker fails every container leg and starts none", async () => {
  const repo = makeRepo();
  const fake = fakeSpawn({ docker: { error: new Error("spawn docker ENOENT") } });
  const { code, io, record, calls } = await runMatrix(repo, { fake });
  assert.equal(code, 1);
  assert.match(io.stderr(), /docker is not reachable: spawn docker ENOENT/);
  assert.equal(calls.filter(({ command, args }) => command === "docker" && args[0] === "run").length, 0);
  for (const key of LEG_KEYS) assert.match(record.matrix.find(({ name }) => name === key).notRun, /docker is not reachable/);
});

test("a Docker that answers with a failure status is unreachable too", async () => {
  const repo = makeRepo();
  const fake = fakeSpawn({ docker: { status: 1, stderr: "Cannot connect to the Docker daemon" } });
  const { code, io } = await runMatrix(repo, { fake });
  assert.equal(code, 1);
  assert.match(io.stderr(), /Cannot connect to the Docker daemon/);
});

test("a container that exits with no report is a failed leg with its status", async () => {
  const repo = makeRepo();
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push(args);
    if (command === "docker" && args[0] === "info") return { status: 0 };
    if (command === "docker") return { status: 137, stdout: "" };
    return { status: 0, stdout: `${JSON.stringify(report())}\n` };
  };
  const io = bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account }, cwd: repo.root });
  assert.equal(await main([], io, { spawn, pack: fakePack }), 1);
  assert.match(io.stderr(), new RegExp(`${LEG_KEYS[0]}: not run \\(the container printed no report, exit 137\\)`));
});

test("a tag-only image is refused before any leg runs", async () => {
  const repo = makeRepo();
  const fake = fakeSpawn();
  const tagged = { ...images, images: { ...images.images, node24: "node:24-bookworm-slim" } };
  const { code, io, calls } = await runMatrix(repo, { fake, main: { images: tagged } });
  assert.equal(code, 1);
  assert.match(io.stderr(), /image node24 is not pinned by digest/);
  assert.equal(calls.length, 0);
});

test("a root container is refused before any leg runs", async () => {
  for (const user of ["root", "0", "0:0", ""]) {
    const repo = makeRepo();
    const fake = fakeSpawn();
    const { code, io, calls } = await runMatrix(repo, { fake, main: { images: { ...images, user } } });
    assert.equal(code, 1, `user ${JSON.stringify(user)}`);
    assert.match(io.stderr(), /container user must be a named non-root user/);
    assert.equal(calls.length, 0);
  }
});

test("the skills-exclusion guard runs in the exported tree and a failure fails the run", async () => {
  const repo = makeRepo();
  const { code, io, record, calls } = await runMatrix(repo, { fake: fakeSpawn({ guard: { status: 1 } }) });
  assert.equal(code, 1);
  assert.match(io.stderr(), /skills-exclusion: 1 failed/);
  const guard = calls.find(({ args }) => args.includes("skills-exclusion"));
  assert.ok(guard.args.some((arg) => arg.endsWith(join("tests", "tools", "openspec", "cli.mjs"))));
  assert.deepEqual(record.matrix.find(({ name }) => name === "skills-exclusion"), { name: "skills-exclusion", total: 1, failed: 1, skipped: 0 });
});

test("the matrix never runs under a CI runner or from inside a test", async () => {
  for (const env of [{ CI: "true" }, { GITHUB_ACTIONS: "true" }, { NODE_TEST_CONTEXT: "child-v8" }]) {
    const repo = makeRepo();
    const { code, calls } = await runMatrix(repo, {}, env);
    assert.equal(code, 1);
    assert.equal(calls.length, 0);
  }
});

test("legEntry sums the steps and keeps the image digest and the runtime", () => {
  assert.deepEqual(legEntry({ name: "node24", image: "sha256:abc", report: report() }), { name: "node24", image: "sha256:abc", node: "22.22.3", arch: "arm64", total: 8, failed: 0, skipped: 0 });
  assert.deepEqual(legEntry({ name: "macos", report: report() }), { name: "macos", node: "22.22.3", arch: "arm64", total: 8, failed: 0, skipped: 0 });
  assert.match(legEntry({ name: "macos", report: report({ problems: ["gh is missing from the image"] }) }).notRun, /gh is missing/);
  assert.match(legEntry({ name: "macos", report: report({ steps: [{ name: "e2e", notRun: "no e2e script" }] }) }).notRun, /e2e: not run \(no e2e script\)/);
});
