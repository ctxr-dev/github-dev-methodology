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
