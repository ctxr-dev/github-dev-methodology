import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { EXIT } from "../tools/gate/errors.mjs";
import { LEG_STEPS, accountProblems, main, missingTools, runLeg } from "../tools/gate/matrix-leg.mjs";
import { packRoot, packedTree } from "../tools/gate/matrix-pack.mjs";
import { packFindings } from "../tools/release/integrity.mjs";
import { put, tempDir } from "./helpers.mjs";

const counted = ({ step }) => ({ entry: { name: step.name, total: 4, failed: 0, skipped: 0 }, output: "" });
const account = () => ({ homedir: tempDir("leg-home-") });
const quiet = () => {};
const leg = (over = {}) => runLeg({ dir: ".", env: {}, packed: false, run: counted, requiredTools: [], info: account, log: quiet, ...over });
const npmEnv = () => ({ ...process.env, HOME: tempDir("leg-npm-home-") });

function packable(files = ["plugins/demo"]) {
  const dir = tempDir("leg-tree-");
  put(dir, "package.json", `${JSON.stringify({ name: "demo", version: "1.0.0", files })}\n`);
  put(dir, "plugins/demo/keep.txt", "shipped\n");
  put(dir, "plugins/demo/drop.txt", "not shipped\n");
  put(dir, "plugins/demo/.npmignore", "drop.txt\n");
  put(dir, "src/app.mjs", "export const answer = 42;\n");
  return dir;
}

test("a leg runs npm test and npm run e2e, and nothing else", () => {
  assert.deepEqual(LEG_STEPS.map(({ script }) => script), ["test", "e2e"]);
});

test("missingTools names the tools that no PATH folder holds as an executable file", () => {
  const bin = tempDir("leg-bin-");
  put(bin, "present-tool", "#!/bin/sh\n", 0o755);
  put(bin, "not-executable", "text\n", 0o644);
  assert.deepEqual(missingTools(["present-tool", "not-executable", "absent-tool"], bin), ["not-executable", "absent-tool"]);
});

test("an account without an entry or without a home folder is a problem", () => {
  assert.deepEqual(accountProblems(account), []);
  assert.match(accountProblems(() => { throw new Error("no passwd entry"); })[0], /no account entry with a home folder: no passwd entry/);
  assert.match(accountProblems(() => ({ homedir: "" }))[0], /home folder/);
  assert.match(accountProblems(() => ({ homedir: join(tempDir("leg-gone-"), "missing") }))[0], /does not exist/);
});

test("runLeg reports the runtime and one entry per step", () => {
  const report = leg();
  assert.equal(report.node, process.versions.node);
  assert.equal(report.arch, process.arch);
  assert.deepEqual(report.problems, []);
  assert.deepEqual(report.steps.map(({ name }) => name), ["unit", "e2e"]);
});

test("a missing tool and a missing account entry are problems of the leg", () => {
  const report = leg({ env: { PATH: "" }, requiredTools: ["gh"], info: () => { throw new Error("none"); } });
  assert.equal(report.problems.length, 2);
  assert.match(report.problems.join("\n"), /gh is missing from the image[\s\S]*no account entry/);
});

test("the steps get the account folder, and the unit step gets the test concurrency", () => {
  const seen = [];
  const home = tempDir("leg-account-");
  leg({ run: (request) => { seen.push(request); return counted(request); }, info: () => ({ homedir: home }), testConcurrency: 2 });
  assert.deepEqual(seen.map(({ env }) => env.GATE_ACCOUNT_HOME), [home, home]);
  assert.deepEqual(seen.map(({ step }) => step.args), [["--test-concurrency=2"], undefined]);
});

test("a step that did not run is reported with its name and reason", () => {
  const run = ({ step }) => (step.name === "e2e" ? { entry: { name: "e2e", notRun: "no e2e script in package.json" }, output: "" } : counted({ step }));
  assert.deepEqual(leg({ run }).steps.find(({ name }) => name === "e2e"), { name: "e2e", notRun: "no e2e script in package.json" });
});

test("the tail of a failing step is logged", () => {
  const logged = [];
  const run = ({ step }) => ({ entry: { name: step.name, total: 1, failed: 1, skipped: 0 }, output: "boom\n" });
  leg({ run, log: (text) => logged.push(text) });
  assert.equal(logged.length, 2);
  assert.match(logged[0], /boom/);
});

test("a packed leg adds the e2e on the packed copy, and an unpacked leg does not", () => {
  const seen = [];
  const run = ({ step, dir }) => {
    seen.push([step.name, dir]);
    return counted({ step });
  };
  const pack = () => ({ tree: "/packed/tree", cleanup: () => seen.push(["cleanup"]) });
  const report = leg({ dir: "/export", packed: true, run, pack });
  assert.deepEqual(report.steps.map(({ name }) => name), ["unit", "e2e", "packed-e2e"]);
  assert.deepEqual(seen, [["unit", "/export"], ["e2e", "/export"], ["packed-e2e", "/packed/tree"], ["cleanup"]]);
  assert.deepEqual(leg({ dir: "/export", run, pack }).steps.map(({ name }) => name), ["unit", "e2e"]);
});

test("a packed copy that cannot be made is a step that did not run", () => {
  const pack = () => { throw new Error("npm pack failed"); };
  assert.deepEqual(leg({ packed: true, pack }).steps.at(-1), { name: "packed-e2e", notRun: "the packed copy could not be made: npm pack failed" });
});

test("the packed copy holds what npm pack ships in place of the path that the files list names", () => {
  const dir = packable();
  const { tree, files, cleanup } = packedTree({ dir, env: npmEnv() });
  try {
    assert.equal(readFileSync(join(tree, "plugins/demo/keep.txt"), "utf8"), "shipped\n");
    assert.equal(existsSync(join(tree, "plugins/demo/drop.txt")), false);
    assert.equal(readFileSync(join(tree, "src/app.mjs"), "utf8"), "export const answer = 42;\n");
    assert.ok(files.some(({ path }) => path === "plugins/demo/keep.txt"));
    assert.ok(files.every(({ sha256 }) => /^[0-9a-f]{64}$/.test(sha256)));
    assert.equal(files.some(({ path }) => path === "plugins/demo/drop.txt"), false);
    assert.equal(existsSync(join(dir, "plugins/demo/drop.txt")), true);
  } finally {
    cleanup();
  }
  assert.equal(existsSync(tree), false);
});

test("a package with no files list, or a files pattern, cannot be packed into a copy", () => {
  const bare = tempDir("leg-bare-");
  put(bare, "package.json", `${JSON.stringify({ name: "bare", version: "1.0.0" })}\n`);
  assert.throws(() => packedTree({ dir: bare, env: npmEnv() }), /no files list/);
  assert.throws(() => packedTree({ dir: packable(["plugins/*"]), env: npmEnv() }), /plugins\/\* is a pattern/);
});

test("the file list that the matrix records is the one that the publish step compares", () => {
  const packed = packRoot({ dir: packable(), env: npmEnv() });
  try {
    const run = (command, args, options) => spawnSync(command, args, { encoding: "utf8", ...options });
    const recorded = { matrix: [{ name: "tarball", files: packed.files }] };
    const onDisk = Object.fromEntries(packed.files.map(({ path, sha256 }) => [path, sha256]));
    assert.deepEqual(packFindings(onDisk, recorded), []);
    assert.equal(run("tar", ["-tzf", packed.tarball]).status, 0);
    assert.match(packFindings({ ...onDisk, "plugins/demo/keep.txt": "0".repeat(64) }, recorded).join("\n"), /differs from the file that the matrix packed/);
  } finally {
    packed.cleanup();
  }
});

test("main prints one JSON line and exits 1 when the leg has a problem", async () => {
  const io = bufferIo();
  const code = await main(["--packed"], io, { runLeg: (options) => ({ node: "1.0.0", arch: "arm64", problems: ["gh is missing from the image"], steps: [], options }) });
  assert.equal(code, EXIT.failed);
  const lines = io.stdout().trim().split("\n");
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).options.packed, true);
});

test("main passes the test concurrency on and refuses unknown arguments", async () => {
  const seen = [];
  const run = (options) => {
    seen.push(options);
    return { node: "1", arch: "x", problems: [], steps: [] };
  };
  assert.equal(await main(["--test-concurrency", "2"], bufferIo(), { runLeg: run }), EXIT.ok);
  assert.equal(seen[0].testConcurrency, 2);
  for (const argv of [["--bogus"], ["--test-concurrency"], ["--test-concurrency", "0"]]) {
    const bad = bufferIo();
    assert.equal(await main(argv, bad, { runLeg: () => assert.fail("must not run") }), EXIT.usage, argv.join(" "));
    assert.match(bad.stderr(), /usage: node tests\/tools\/gate\/matrix-leg\.mjs/);
  }
});
