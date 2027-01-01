import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/drift.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { fakeExec } from "./lib/fakes.mjs";
import { NOW } from "./lib/rows.mjs";

const PLUGIN_ROOT = join(SKILL_DIR, "..", "..");

function context(t, { env = {}, rulesIn } = {}) {
  const account = tmpDir(t, "drift-cmd-account-");
  const rulesFile = join(rulesIn ?? join(account, ".codex"), "rules", "calmer.rules");
  mkdirSync(dirname(rulesFile), { recursive: true });
  writeFileSync(rulesFile, "rules\n");
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  const exec = fakeExec({ "codex --version": { stdout: "codex-cli 0.150.0" } });
  const ctx = { home: tmpDir(t, "drift-cmd-vars-"), account, env, atomic, exec, now: Date.parse(NOW), who: { home: "/Users/dana", user: "dana" } };
  return { ctx, rulesFile, calls: () => exec.calls.map((call) => call.key) };
}

for (const args of [["check"], ["check", "--session"]]) {
  test(`calmer drift ${args.join(" ")} names the plugin folder to the Claude plugin check and the rules file that init writes to the Codex rules check`, async (t) => {
    const { ctx, rulesFile, calls } = context(t);
    const result = await run(args, ctx);
    assert.ok(!result.lines.some((line) => line.includes("{rules_file}")), result.lines.join("\n"));
    assert.ok(calls().some((key) => key.startsWith(`codex execpolicy check --rules ${rulesFile} gh pr merge`)), calls().join("\n"));
    if (args.length === 1) assert.ok(calls().includes(`claude plugin validate ${PLUGIN_ROOT}`));
  });
}

test("calmer drift check reads the Codex rules file under the Codex home of the environment", async (t) => {
  const codexHome = tmpDir(t, "drift-cmd-codex-home-");
  const { ctx, rulesFile, calls } = context(t, { env: { CODEX_HOME: codexHome }, rulesIn: codexHome });
  await run(["check"], ctx);
  assert.ok(calls().some((key) => key.startsWith(`codex execpolicy check --rules ${rulesFile} `)), calls().join("\n"));
});
