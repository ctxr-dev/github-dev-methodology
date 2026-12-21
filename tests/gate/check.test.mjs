import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { main } from "../tools/gate/check.mjs";
import { describeCommit } from "../tools/gate/fingerprint.mjs";
import { readRecord } from "../tools/gate/record.mjs";
import { CHECK_STEPS, verify } from "../tools/gate/verify.mjs";
import { BASE_SCRIPTS, fakeBin, makeRepo, put, tempDir } from "./helpers.mjs";

const passing = (name) => ({ entry: { name, total: 2, failed: 0, skipped: 0 }, output: "" });
const stepsOf = (results) => () => results.map((result) => () => result);
const ioFor = (repo, env = {}) => bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account, ...env }, cwd: repo.root });
const recordOf = (repo) => {
  const { fingerprint } = describeCommit(repo.root, repo.head());
  return { fingerprint, record: readRecord(repo.state, fingerprint) };
};
const runCheck = (argv, io, deps) => main(argv, io, { bootstrapCheck: () => [], ...deps });

test("check refuses under a CI runner and writes nothing", async () => {
  const repo = makeRepo();
  for (const env of [{ CI: "true" }, { GITHUB_ACTIONS: "true" }]) {
    const io = ioFor(repo, env);
    assert.equal(await runCheck([], io, { steps: stepsOf(CHECK_STEPS.map(passing)) }), 1);
    assert.match(io.stderr(), /CI runner never writes/);
  }
  assert.equal(existsSync(join(repo.state, "evidence")), false);
});

test("check refuses a dirty tree and names the path", async () => {
  const repo = makeRepo();
  put(repo.root, "src/app.mjs", "export const answer = 0;\n");
  const io = ioFor(repo);
  assert.equal(await runCheck([], io, { steps: stepsOf(CHECK_STEPS.map(passing)) }), 1);
  assert.match(io.stderr(), /not clean outside evidence\/[\s\S]*src\/app\.mjs/);
  assert.equal(existsSync(join(repo.state, "evidence")), false);
});

test("check refuses to run from inside a test", async () => {
  const repo = makeRepo();
  const io = ioFor(repo, { NODE_TEST_CONTEXT: "child-v8" });
  assert.equal(await runCheck([], io, { steps: stepsOf(CHECK_STEPS.map(passing)) }), 1);
  assert.match(io.stderr(), /inside a test/);
});

test("check refuses to start while bootstrap:check fails: it prints the problems and runs no step", async () => {
  const repo = makeRepo();
  const asked = [];
  const ran = [];
  const bootstrapCheck = (args) => {
    asked.push(args);
    return ["core.hooksPath is not .githooks: run npm install, which sets it", "Node 22.0.0 is below 22.22.3"];
  };
  const steps = () => [() => {
    ran.push("unit");
    return passing("unit");
  }];
  const io = ioFor(repo, { GH_CONFIG_DIR: "/agent/gh" });
  assert.equal(await main([], io, { steps, bootstrapCheck }), 1);
  assert.match(io.stderr(), /bootstrap:check fails[\s\S]*core\.hooksPath is not \.githooks[\s\S]*Node 22\.0\.0 is below 22\.22\.3/);
  assert.deepEqual(ran, []);
  assert.deepEqual(asked, [{ cwd: repo.root, env: io.env }]);
  assert.equal(existsSync(join(repo.state, "evidence")), false);
});

test("check asks bootstrap:check last: a CI runner or a dirty tree is refused before any gh call", async () => {
  const repo = makeRepo();
  let asked = 0;
  const bootstrapCheck = () => {
    asked += 1;
    return [];
  };
  const deps = { steps: stepsOf(CHECK_STEPS.map(passing)), bootstrapCheck };
  assert.equal(await main([], ioFor(repo, { CI: "true" }), deps), 1);
  put(repo.root, "src/app.mjs", "export const answer = 0;\n");
  assert.equal(await main([], ioFor(repo), deps), 1);
  assert.equal(asked, 0);
});

test("every step gets the state folder of the repository in GATE_STATE_DIR, beside the environment", async () => {
  const repo = makeRepo();
  const seen = [];
  const steps = ({ env }) => {
    seen.push(env);
    return [() => passing("unit")];
  };
  const io = ioFor(repo, { GH_CONFIG_DIR: "/agent/gh" });
  await runCheck([], io, { steps });
  assert.deepEqual(seen, [{ ...io.env, GATE_STATE_DIR: repo.state }]);
});

test("a passing run writes a record that verify accepts", async () => {
  const repo = makeRepo();
  const io = ioFor(repo);
  assert.equal(await runCheck([], io, { steps: stepsOf(CHECK_STEPS.map(passing)) }), 0, io.stderr());
  const { fingerprint, record } = recordOf(repo);
  assert.deepEqual(verify({ record, fingerprint, gateDigest: record.gateDigest }), { ok: true, problems: [] });
  assert.match(io.stdout(), /unit: 2 run, 0 failed, 0 skipped/);
});

test("a failed step exits 1 and the record says so", async () => {
  const repo = makeRepo();
  const results = CHECK_STEPS.map((name) => (name === "unit" ? { entry: { name, total: 4, failed: 2, skipped: 0 }, output: "boom" } : passing(name)));
  const io = ioFor(repo);
  assert.equal(await runCheck([], io, { steps: stepsOf(results) }), 1);
  assert.equal(recordOf(repo).record.check[0].failed, 2);
  assert.match(io.stderr(), /boom[\s\S]*the record does not verify[\s\S]*unit: 2 failed/);
});

test("a step that did not run leaves a partial record that verify refuses", async () => {
  const repo = makeRepo();
  const results = CHECK_STEPS.map((name) => (name === "plugin" ? { entry: { name, notRun: "claude was not found" }, output: "" } : passing(name)));
  const io = ioFor(repo);
  assert.equal(await runCheck([], io, { steps: stepsOf(results) }), 1);
  assert.match(io.stderr(), /plugin: not run \(claude was not found\)/);
});

test("the steps run in an export of the commit, not in the working tree", async () => {
  const repo = makeRepo({ extra: { ".gitignore": "ignored.txt\n" } });
  put(repo.root, "ignored.txt", "local only\n");
  const seen = [];
  const steps = ({ dir }) => [() => {
    seen.push({ dir, hasSource: existsSync(join(dir, "src/app.mjs")), hasIgnored: existsSync(join(dir, "ignored.txt")) });
    return passing("unit");
  }];
  await runCheck([], ioFor(repo), { steps });
  assert.equal(seen.length, 1);
  assert.notEqual(seen[0].dir, repo.root);
  assert.deepEqual([seen[0].hasSource, seen[0].hasIgnored], [true, false]);
  assert.equal(existsSync(seen[0].dir), false);
});

test("an argument is a usage error", async () => {
  const repo = makeRepo();
  assert.equal(await runCheck(["--all"], ioFor(repo), { steps: stepsOf([]) }), 64);
});

const SAMPLE_TEST = (body) => `import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("sample", () => { ${body} });\n`;
const PLUGIN_MANIFEST = `${JSON.stringify({ name: "fx", version: "1.0.0" })}\n`;

function realEnv(repo) {
  const bin = fakeBin(tempDir("gate-bin-"), "claude", "exit 0");
  return { PATH: [bin, process.env.PATH].join(delimiter), HOME: repo.account, GATE_ACCOUNT_HOME: repo.account };
}

test("the real steps run npm scripts in the export and read their reports", async () => {
  const repo = makeRepo({ extra: { "tests/sample.test.mjs": SAMPLE_TEST("assert.equal(1, 1);"), "plugins/fx/.claude-plugin/plugin.json": PLUGIN_MANIFEST } });
  const io = bufferIo({ env: realEnv(repo), cwd: repo.root });
  assert.equal(await runCheck([], io), 0, io.stderr() + io.stdout());
  const { fingerprint, record } = recordOf(repo);
  assert.deepEqual(record.check.map((entry) => entry.name), CHECK_STEPS);
  assert.ok(record.check.every((entry) => entry.total > 0 && entry.failed === 0 && entry.skipped === 0));
  assert.deepEqual(verify({ record, fingerprint, gateDigest: record.gateDigest }), { ok: true, problems: [] });
});

test("a failing test of the real unit step is recorded as failed from the JUnit report", async () => {
  const repo = makeRepo({ extra: { "tests/sample.test.mjs": SAMPLE_TEST("assert.equal(1, 2);"), "plugins/fx/.claude-plugin/plugin.json": PLUGIN_MANIFEST } });
  const io = bufferIo({ env: realEnv(repo), cwd: repo.root });
  assert.equal(await runCheck([], io), 1);
  const unit = recordOf(repo).record.check.find((entry) => entry.name === "unit");
  assert.ok(unit.total > 0 && unit.failed > 0);
});

test("an unavailable step is reported as unavailable and does not fail a local run", async () => {
  const repo = makeRepo();
  const results = CHECK_STEPS.map((name) => (name === "e2e:live" ? { entry: { name, notRun: "unavailable: no token" }, output: "" } : passing(name)));
  const io = ioFor(repo);
  assert.equal(await runCheck([], io, { steps: stepsOf(results) }), 0, io.stderr());
  assert.match(io.stdout(), /e2e:live: unavailable \(no token\)/);
  assert.doesNotMatch(io.stdout(), /not run/);
  const { fingerprint, record } = recordOf(repo);
  assert.deepEqual(verify({ record, fingerprint, gateDigest: record.gateDigest }), { ok: true, problems: [] });
  assert.equal(verify({ record, fingerprint, gateDigest: record.gateDigest, release: true }).ok, false);
});

test("the real steps record a runner that exits 3 as unavailable and the local run still passes", async () => {
  const scripts = { ...BASE_SCRIPTS, "e2e:live": `node -e 'process.stderr.write("no token\\n");process.exit(3)'` };
  const repo = makeRepo({ scripts, extra: { "tests/sample.test.mjs": SAMPLE_TEST("assert.equal(1, 1);"), "plugins/fx/.claude-plugin/plugin.json": PLUGIN_MANIFEST } });
  const io = bufferIo({ env: realEnv(repo), cwd: repo.root });
  assert.equal(await runCheck([], io), 0, io.stderr() + io.stdout());
  assert.match(io.stdout(), /e2e:live: unavailable \(no token\)/);
  const { fingerprint, record } = recordOf(repo);
  assert.deepEqual(record.check.find((entry) => entry.name === "e2e:live"), { name: "e2e:live", notRun: "unavailable: no token" });
  assert.equal(verify({ record, fingerprint, gateDigest: record.gateDigest }).ok, true);
});

test("the real steps record a runner that exits 1 as failed and the run fails", async () => {
  const scripts = { ...BASE_SCRIPTS, "e2e:clients": "node -e 'process.exit(1)'" };
  const repo = makeRepo({ scripts, extra: { "tests/sample.test.mjs": SAMPLE_TEST("assert.equal(1, 1);"), "plugins/fx/.claude-plugin/plugin.json": PLUGIN_MANIFEST } });
  const io = bufferIo({ env: realEnv(repo), cwd: repo.root });
  assert.equal(await runCheck([], io), 1);
  assert.deepEqual(recordOf(repo).record.check.find((entry) => entry.name === "e2e:clients"), { name: "e2e:clients", total: 1, failed: 1, skipped: 0 });
});
