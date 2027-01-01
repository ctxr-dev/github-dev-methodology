import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/selfheal-drift.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { fakeExec } from "./lib/fakes.mjs";
import { NOW } from "./lib/rows.mjs";

const assetsDir = join(SKILL_DIR, "assets");
const PLUGIN_ROOT = join(SKILL_DIR, "..", "..");
const atomic = () => createFsAtomic({ sinks: loadSinks(join(assetsDir, "sinks")), masker: seededMasker() });

function portsOf(t, { rules = true, env = {} } = {}) {
  const account = tmpDir(t, "drift-account-");
  const rulesFile = join(account, ".codex", "rules", "calmer.rules");
  if (rules) {
    mkdirSync(dirname(rulesFile), { recursive: true });
    writeFileSync(rulesFile, "prefix_rule(pattern=[\"gh\"], decision=\"allow\")\n");
  }
  const exec = fakeExec({});
  const ports = { home: tmpDir(t, "drift-home-"), account, env, assetsDir, now: Date.parse(NOW), cwd: account, exec, atomic: atomic() };
  return { ports, exec, rulesFile };
}

const keysOf = (exec) => exec.calls.map((call) => call.key);

test("the doctor check names the plugin folder to the Claude plugin check", async (t) => {
  const { ports, exec } = portsOf(t);
  await doctorChecks(ports);
  assert.ok(keysOf(exec).includes(`claude plugin validate ${PLUGIN_ROOT}`));
});

test("the doctor check names the Codex rules file that init writes to the Codex rules check", async (t) => {
  const { ports, exec, rulesFile } = portsOf(t);
  await doctorChecks(ports);
  assert.ok(keysOf(exec).some((key) => key.startsWith(`codex execpolicy check --rules ${rulesFile} gh pr merge`)));
});

test("a Codex home from the environment decides where the rules file is", async (t) => {
  const codexHome = tmpDir(t, "drift-codex-home-");
  mkdirSync(join(codexHome, "rules"), { recursive: true });
  writeFileSync(join(codexHome, "rules", "calmer.rules"), "rules\n");
  const { ports, exec } = portsOf(t, { rules: false, env: { CODEX_HOME: codexHome } });
  await doctorChecks(ports);
  assert.ok(keysOf(exec).some((key) => key.startsWith(`codex execpolicy check --rules ${join(codexHome, "rules", "calmer.rules")} `)));
});

test("a machine with no Codex rules file does not run the rules check and reads it as not checked", async (t) => {
  const { ports, exec } = portsOf(t, { rules: false });
  const line = await doctorChecks(ports);
  assert.ok(!keysOf(exec).some((key) => key.startsWith("codex execpolicy")));
  assert.match((line.details ?? [line.message]).join("\n"), /codex\.rules-engine: /);
});
