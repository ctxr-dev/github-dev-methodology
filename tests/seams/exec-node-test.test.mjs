import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ALLOWED_TOOLS, ExecRefused, createExec } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir } from "./lib/tmp.mjs";

const SAFE_PATH = "/usr/bin:/bin";

function exportWith(home, name, testBody) {
  const dir = join(home, "contrib", "proof", name);
  mkdirSync(join(dir, "tests"), { recursive: true });
  writeFileSync(join(dir, "tests", "sample.test.mjs"), testBody);
  return dir;
}

const execFor = (home, extra = {}) => createExec({ home, env: { PATH: SAFE_PATH, SECRET_SETTING: "do-not-pass", ...extra } });
const PASSING = 'import { test } from "node:test";\ntest("fine", () => {});\n';
const FAILING = 'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("broken", () => assert.equal(1, 2));\n';

test("a passing folder is ok with code 0 and the output of the run", (t) => {
  const home = tmpDir(t);
  const answer = execFor(home).nodeTest(exportWith(home, "green", PASSING));
  assert.equal(answer.ok, true);
  assert.equal(answer.code, 0);
  assert.match(answer.output, /fine/);
});

test("a failing test makes the answer not ok with a non-zero code", (t) => {
  const home = tmpDir(t);
  const answer = execFor(home).nodeTest(exportWith(home, "red", FAILING));
  assert.equal(answer.ok, false);
  assert.notEqual(answer.code, 0);
  assert.match(answer.output, /broken/);
});

test("a folder outside the contrib folder is refused and no process starts", (t) => {
  const home = tmpDir(t);
  const calls = [];
  const exec = createExec({ home, env: { PATH: SAFE_PATH }, spawnSyncImpl: (...args) => (calls.push(args), { status: 0, stdout: "", stderr: "" }) });
  const elsewhere = tmpDir(t, "elsewhere-");
  mkdirSync(join(home, "state"));
  const outside = [elsewhere, home, join(home, "state"), join(home, "contrib-other"), join(home, "contrib", "..", "state")];
  mkdirSync(join(home, "contrib-other"));
  for (const bad of outside) assert.throws(() => exec.nodeTest(bad), (error) => error instanceof ExecRefused, bad);
  assert.equal(calls.length, 0);
});

test("the contrib folder itself, a relative path, a missing path, a file and a non-string are refused", (t) => {
  const home = tmpDir(t);
  const dir = exportWith(home, "green", PASSING);
  const exec = execFor(home);
  for (const bad of [join(home, "contrib"), "contrib/proof/green", "", undefined, null, 7, join(home, "contrib", "missing"), join(dir, "tests", "sample.test.mjs")]) {
    assert.throws(() => exec.nodeTest(bad), (error) => error instanceof ExecRefused, String(bad));
  }
});

test("a symlink inside contrib that leads outside is refused, and one that stays inside is run from its real folder", (t) => {
  const home = tmpDir(t);
  const elsewhere = tmpDir(t, "elsewhere-");
  mkdirSync(join(home, "contrib"));
  symlinkSync(elsewhere, join(home, "contrib", "escape"));
  const exec = execFor(home);
  assert.throws(() => exec.nodeTest(join(home, "contrib", "escape")), (error) => error instanceof ExecRefused);
  const dir = exportWith(home, "green", PASSING);
  symlinkSync(dir, join(home, "contrib", "alias"));
  assert.equal(exec.nodeTest(join(home, "contrib", "alias")).ok, true);
});

test("the call is fixed: exactly node --test, the folder as cwd, no shell, a closed stdin, piped output, a timeout, and PATH and HOME only", (t) => {
  const home = tmpDir(t);
  const dir = exportWith(home, "green", PASSING);
  const calls = [];
  const exec = createExec({ home, env: { PATH: `./bin:${SAFE_PATH}`, TOKEN: "secret", HOME: "/real/home", GH_TOKEN: "x" }, spawnSyncImpl: (...args) => (calls.push(args), { status: 0, stdout: "out\n", stderr: "err\n" }) });
  assert.deepEqual(exec.nodeTest(dir), { ok: true, code: 0, output: "out\nerr\n" });
  assert.equal(calls.length, 1);
  const [command, args, options] = calls[0];
  assert.equal(command, process.execPath);
  assert.deepEqual(args, ["--test"]);
  assert.equal(options.cwd, dir);
  assert.deepEqual(Object.keys(options.env).sort(), ["HOME", "PATH"]);
  assert.equal(options.env.PATH, SAFE_PATH);
  assert.notEqual(options.env.HOME, "/real/home");
  assert.notEqual(options.shell, true);
  assert.equal(options.stdio[0], "ignore");
  assert.deepEqual(options.stdio.slice(1), ["pipe", "pipe"]);
  assert.equal(Number.isInteger(options.timeout) && options.timeout > 0, true);
  assert.equal(Number.isInteger(options.maxBuffer) && options.maxBuffer > 0, true);
});

test("a run that cannot start, times out or overflows is a not-ok answer with its message, never a throw", (t) => {
  const home = tmpDir(t);
  const dir = exportWith(home, "green", PASSING);
  const failing = (error) => createExec({ home, env: { PATH: SAFE_PATH }, spawnSyncImpl: () => ({ status: null, signal: null, stdout: "", stderr: "", error }) });
  const timedOut = failing(Object.assign(new Error("spawnSync node ETIMEDOUT"), { code: "ETIMEDOUT" })).nodeTest(dir);
  assert.deepEqual([timedOut.ok, timedOut.code, /ETIMEDOUT/.test(timedOut.output)], [false, null, true]);
  const overflow = failing(Object.assign(new Error("spawnSync node ENOBUFS"), { code: "ENOBUFS" })).nodeTest(dir);
  assert.deepEqual([overflow.ok, /ENOBUFS/.test(overflow.output)], [false, true]);
});

test("the allowed programs did not widen", () => {
  assert.deepEqual([...ALLOWED_TOOLS], ["git", "gh", "ps"]);
});
