import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DEATH_CEILING_MS, runOwned, runOwnedAsync } from "../../e2e/scenarios/lib/children.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const WORLD = new URL("../../e2e/scenarios/lib/world.mjs", import.meta.url).href;
const HANG_GUARD_MS = 2 * DEATH_CEILING_MS;
const POLL_MS = 25;
const SLEEP_SECONDS = 600;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

async function until(condition, what) {
  const deadline = Date.now() + HANG_GUARD_MS;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`gave up waiting for ${what} after ${HANG_GUARD_MS} ms`);
    await sleep(POLL_MS);
  }
}

const pidFrom = (file) => (existsSync(file) ? Number(readFileSync(file, "utf8").trim()) || 0 : 0);

const SLEEPER = (dir) => `echo $$ > ${join(dir, "child.pid")}; sleep ${SLEEP_SECONDS} & echo $! > ${join(dir, "grandchild.pid")}; wait`;

const CALLS = {
  sync: (dir) => `world.run("sh", ["-c", ${JSON.stringify(SLEEPER(dir))}]);`,
  async: (dir) => `await world.runAsync("sh", ["-c", ${JSON.stringify(SLEEPER(dir))}]);`,
};

function scenarioLike(t, call) {
  const dir = tmpDir(t, "e2e-lifecycle-");
  const driver = join(dir, "driver.mjs");
  writeFileSync(driver, [
    `import { createWorld } from ${JSON.stringify(WORLD)};`,
    `import { writeFileSync } from "node:fs";`,
    "const cleanups = [];",
    "const world = createWorld({ after: (fn) => cleanups.push(fn) }, { configured: false });",
    `writeFileSync(${JSON.stringify(join(dir, "sandbox.root"))}, world.sandbox.root);`,
    call(dir),
    "",
  ].join("\n"));
  const parent = spawn(process.execPath, [driver], { stdio: "ignore" });
  t.after(() => {
    for (const file of ["child.pid", "grandchild.pid"]) {
      const pid = pidFrom(join(dir, file));
      if (pid && alive(pid)) process.kill(pid, "SIGKILL");
    }
    if (parent.exitCode === null && parent.signalCode === null) parent.kill("SIGKILL");
    const root = join(dir, "sandbox.root");
    if (existsSync(root)) rmSync(readFileSync(root, "utf8"), { recursive: true, force: true });
  });
  return { dir, parent };
}

async function childrenOf(dir) {
  await until(() => pidFrom(join(dir, "child.pid")) > 0 && pidFrom(join(dir, "grandchild.pid")) > 0, "the helper-run child to start");
  return [pidFrom(join(dir, "child.pid")), pidFrom(join(dir, "grandchild.pid"))];
}

async function assertChildrenDie(t, call, signal) {
  const { dir, parent } = scenarioLike(t, call);
  const pids = await childrenOf(dir);
  for (const pid of pids) assert.ok(alive(pid), `child ${pid} should be running before the scenario is killed`);
  const closed = new Promise((resolve) => parent.on("close", resolve));
  parent.kill(signal);
  await closed;
  await until(() => pids.every((pid) => !alive(pid)), `the children ${pids.join(", ")} to die with their scenario`);
}

for (const [name, call] of Object.entries(CALLS)) {
  for (const signal of ["SIGTERM", "SIGINT", "SIGKILL"]) {
    test(`a ${name} helper child and its own child die when the scenario gets ${signal}`, async (t) => {
      await assertChildrenDie(t, call, signal);
    });
  }
}

const RUN_OPTIONS = { cwd: process.cwd(), env: process.env, timeout: HANG_GUARD_MS };

test("a helper child keeps its exit status, output and input", () => {
  const result = runOwned("sh", ["-c", "cat; echo err >&2; exit 7"], { ...RUN_OPTIONS, input: "hello" });
  assert.deepEqual(result, { status: 7, signal: null, stdout: "hello", stderr: "err\n" });
});

test("a helper child that dies by a signal reports that signal", () => {
  const result = runOwned("sh", ["-c", "kill -9 $$"], RUN_OPTIONS);
  assert.equal(result.status, null);
  assert.equal(result.signal, "SIGKILL");
});

test("a command that cannot start exits 127 with the reason", () => {
  const result = runOwned("no-such-command-for-e2e", [], RUN_OPTIONS);
  assert.equal(result.status, 127);
  assert.match(result.stderr, /no-such-command-for-e2e/);
});

test("a helper child that outlives its timeout dies with its own child", async (t) => {
  const dir = tmpDir(t, "e2e-timeout-");
  const result = runOwned("sh", ["-c", SLEEPER(dir)], { ...RUN_OPTIONS, timeout: 3000 });
  assert.equal(result.signal, "SIGTERM");
  const pids = [pidFrom(join(dir, "child.pid")), pidFrom(join(dir, "grandchild.pid"))];
  assert.ok(pids.every((pid) => pid > 0));
  await until(() => pids.every((pid) => !alive(pid)), `the children ${pids.join(", ")} to die at the timeout`);
});

test("an async helper child that outlives its timeout dies with its own child", async (t) => {
  const dir = tmpDir(t, "e2e-timeout-async-");
  const result = await runOwnedAsync("sh", ["-c", SLEEPER(dir)], { ...RUN_OPTIONS, timeout: 3000 });
  assert.equal(result.signal, "SIGKILL");
  const pids = [pidFrom(join(dir, "child.pid")), pidFrom(join(dir, "grandchild.pid"))];
  await until(() => pids.every((pid) => !alive(pid)), `the children ${pids.join(", ")} to die at the timeout`);
});

test("a helper child keeps the scenario as its parent, because the product derives its session from the parent", () => {
  const result = runOwned("sh", ["-c", "ps -o ppid= -p $$"], RUN_OPTIONS);
  assert.equal(Number(result.stdout.trim()), process.pid);
});

test("a background process that a helper child left behind dies when the scenario ends normally", async (t) => {
  const { dir, parent } = scenarioLike(t, (where) => `world.run("sh", ["-c", "sleep ${SLEEP_SECONDS} >/dev/null 2>&1 & echo $! > ${join(where, "grandchild.pid")}"]);`);
  await until(() => pidFrom(join(dir, "grandchild.pid")) > 0, "the background process to start");
  const pid = pidFrom(join(dir, "grandchild.pid"));
  await until(() => parent.exitCode !== null || parent.signalCode !== null, "the scenario to end");
  await until(() => !alive(pid), `the background process ${pid} to die with its scenario`);
});
