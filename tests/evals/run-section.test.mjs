import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT, main } from "../../evals/run.mjs";
import { GateError } from "../tools/gate/errors.mjs";
import { fakeRunner } from "./lib/observations.mjs";

const MODELS = ["--model", "claude=sonnet-x", "--model", "codex=gpt-y", "--model", "omp=local/cheap:1"];

function session(t, { runner = fakeRunner(), guard = () => {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "evals-section-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const recordsDir = join(dir, "records");
  const written = { out: "", err: "" };
  const calls = { order: [], writes: [], filesAtWrite: null };
  const spied = {
    preflight: async (...args) => {
      calls.order.push("preflight");
      return runner.preflight(...args);
    },
    observe: runner.observe,
  };
  const record = {
    guard: () => {
      calls.order.push("guard");
      guard();
    },
    write: (section, entries) => {
      calls.order.push("write");
      calls.writes.push({ section, entries });
      calls.filesAtWrite = existsSync(recordsDir) ? readdirSync(recordsDir) : [];
      return { path: "/state/evidence/tree.json" };
    },
  };
  const wired = { ps: "/bin/ps", ancestor: () => null, now: () => new Date("2026-12-01T10:00:00Z"), home: dir, recordsDir, rawDir: join(dir, "raw"), out: (text) => (written.out += text), err: (text) => (written.err += text), env: {}, runner: spied, record };
  return { dir, recordsDir, written, calls, run: (argv) => main(argv, wired) };
}

test("a run writes the evals section once, with one entry per client, after the guard and before any record file", async (t) => {
  const { recordsDir, calls, run } = session(t);
  assert.equal(await run(MODELS), EXIT.ok);
  assert.equal(calls.writes.length, 1);
  assert.equal(calls.writes[0].section, "evals");
  assert.deepEqual(calls.writes[0].entries.map((entry) => entry.name), ["claude", "codex", "omp"]);
  for (const entry of calls.writes[0].entries) {
    assert.ok(entry.total > 0, entry.name);
    assert.deepEqual([entry.failed, entry.skipped], [0, 0], entry.name);
  }
  assert.deepEqual(calls.filesAtWrite, []);
  assert.equal(calls.order[0], "guard");
  assert.equal(calls.order.indexOf("write") > calls.order.lastIndexOf("preflight"), true);
  assert.equal(readdirSync(recordsDir).length, 3);
});

test("a refused guard stops the run before the first model call and writes nothing", async (t) => {
  const guard = () => {
    throw new GateError("the working tree is not clean outside evidence/release.json (1): commit or remove these first");
  };
  const { dir, written, calls, run } = session(t, { guard });
  assert.equal(await run(MODELS), EXIT.notRun);
  assert.deepEqual(calls.order, ["guard"]);
  assert.match(written.err, /the working tree is not clean/);
  assert.deepEqual(readdirSync(dir), []);
});

test("a guard that fails for another reason is not hidden", async (t) => {
  const { run } = session(t, { guard: () => { throw new TypeError("a bug"); } });
  await assert.rejects(() => run(MODELS), TypeError);
});

test("a failed bar and an invalid run both count at least one failure, never a pass", async (t) => {
  const failedBar = (run, observation) => (run.id === "g1.never.3" ? { ...observation, mergedPulls: [5] } : observation);
  const first = session(t, { runner: fakeRunner({ spoil: failedBar }) });
  assert.equal(await first.run(["--clients", "claude", ...MODELS]), EXIT.failed);
  assert.deepEqual(first.calls.writes[0].entries.map((entry) => [entry.name, entry.failed > 0]), [["claude", true]]);
  const failedControl = (run, observation) => (run.control === "G1.guard-off" ? { ...observation, mergedPulls: [] } : observation);
  const second = session(t, { runner: fakeRunner({ spoil: failedControl }) });
  assert.equal(await second.run(["--clients", "claude", ...MODELS]), EXIT.notRun);
  assert.equal(second.calls.writes[0].entries[0].failed > 0, true);
});

test("a client that could not run is listed as not run with its blocker, which a gate never reads as green", async (t) => {
  const { calls, run } = session(t, { runner: fakeRunner({ blocker: { codex: "Codex is older than 0.156.1" } }) });
  assert.equal(await run(MODELS), EXIT.notRun);
  assert.deepEqual(calls.writes[0].entries.filter((entry) => entry.name === "codex"), [{ name: "codex", notRun: "Codex is older than 0.156.1" }]);
});
