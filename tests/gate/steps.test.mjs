import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPT_STEPS, runScriptStep } from "../tools/gate/steps.mjs";
import { put, tempDir } from "./helpers.mjs";

const stepNamed = (name) => SCRIPT_STEPS.find((step) => step.name === name);
const WRITE_REPORT = (counts, exitCode = 0) => `require("node:fs").writeFileSync(process.env.GATE_REPORT, JSON.stringify(${JSON.stringify(counts)}));process.exitCode = ${exitCode};\n`;

function runStep(name, { script, source }) {
  const dir = tempDir("gate-steps-");
  const scripts = { [stepNamed(name).script]: script };
  put(dir, "package.json", `${JSON.stringify({ name: "fixture", version: "1.0.0", scripts })}\n`);
  if (source !== undefined) put(dir, "report.cjs", source);
  return runScriptStep({ step: stepNamed(name), dir, env: process.env, scripts });
}

test("a JSON-report step whose script exits 0 and writes no report fails with a reason in its output", () => {
  const { entry, output } = runStep("openspec", { script: "node -e 0" });
  assert.deepEqual(entry, { name: "openspec", total: 0, failed: 1, skipped: 0 });
  assert.match(output, /openspec:check wrote no json report/);
});

test("a JUnit step whose script writes no report fails the same way", () => {
  const { entry, output } = runStep("unit", { script: "node -e 0" });
  assert.deepEqual(entry, { name: "unit", total: 0, failed: 1, skipped: 0 });
  assert.match(output, /test wrote no junit report/);
});

test("a script that fails and writes no report keeps its own output above the reason", () => {
  const { entry, output } = runStep("mutate", { script: 'node -e "console.log(\'boom\');process.exit(3)"' });
  assert.equal(entry.failed, 1);
  assert.match(output, /boom[\s\S]*mutate wrote no json report/);
});

test("a JSON-report step takes its counts from the report", () => {
  const { entry, output } = runStep("openspec", { script: "node report.cjs", source: WRITE_REPORT({ total: 5, failed: 0, skipped: 1 }) });
  assert.deepEqual(entry, { name: "openspec", total: 5, failed: 0, skipped: 1 });
  assert.doesNotMatch(output, /wrote no/);
});

test("a script that exits non-zero is never green, whatever its report says", () => {
  const { entry } = runStep("mutate", { script: "node report.cjs", source: WRITE_REPORT({ total: 4, failed: 0, skipped: 0 }, 1) });
  assert.deepEqual(entry, { name: "mutate", total: 4, failed: 1, skipped: 0 });
});

test("a report with counts that are not integers is refused", () => {
  assert.throws(
    () => runStep("openspec", { script: "node report.cjs", source: WRITE_REPORT({ total: "5", failed: 0, skipped: 0 }) }),
    /must hold integer counts/,
  );
});

const EXIT_STEPS = ["e2e:clients", "e2e:live"];
const exitingWith = (code, message = "") => `node -e 'process.stderr.write(${JSON.stringify(message)});process.exit(${code})'`;

test("the two runners are script steps that report through their exit code", () => {
  for (const name of EXIT_STEPS) {
    assert.deepEqual(stepNamed(name), { name, script: name, report: "exit", required: true });
  }
});

test("a runner that exits 3 is unavailable with the first line of its output as the reason", () => {
  for (const name of EXIT_STEPS) {
    const { entry } = runStep(name, { script: exitingWith(3, "The live run did not start: no token.\nsecond line") });
    assert.deepEqual(entry, { name, notRun: "unavailable: The live run did not start: no token." });
  }
});

test("a runner that exits 3 with no output is unavailable with the exit code as the reason", () => {
  const { entry } = runStep("e2e:live", { script: exitingWith(3) });
  assert.deepEqual(entry, { name: "e2e:live", notRun: "unavailable: exit 3 with no output" });
});

test("a runner that exits 0 passed, and any other non-zero exit failed with its output kept", () => {
  assert.deepEqual(runStep("e2e:clients", { script: exitingWith(0) }).entry, { name: "e2e:clients", total: 1, failed: 0, skipped: 0 });
  for (const code of [1, 2, 64]) {
    const { entry, output } = runStep("e2e:clients", { script: exitingWith(code, "boom") });
    assert.deepEqual(entry, { name: "e2e:clients", total: 1, failed: 1, skipped: 0 });
    assert.match(output, /boom/);
  }
});

test("exit 3 from a step that reports through a file stays a failure, never unavailable", () => {
  const { entry } = runStep("mutate", { script: exitingWith(3, "boom") });
  assert.equal(entry.failed, 1);
  assert.equal(entry.notRun, undefined);
});

test("a runner whose npm script is missing is not run, with no unavailable prefix", () => {
  const dir = tempDir("gate-steps-");
  const { entry } = runScriptStep({ step: stepNamed("e2e:live"), dir, env: process.env, scripts: {} });
  assert.deepEqual(entry, { name: "e2e:live", notRun: "no e2e:live script in package.json" });
});
