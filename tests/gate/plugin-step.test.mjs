import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { runPluginStep } from "../tools/gate/steps.mjs";
import { fakeBin, put, tempDir } from "./helpers.mjs";

const MANIFEST = `${JSON.stringify({ name: "fx", version: "1.0.0" })}\n`;
const CATALOG = `${JSON.stringify({ name: "fx-catalog", plugins: [] })}\n`;
const WARNING = "warning: unknown field in plugin.json";

const claudeBody = (verdict) => [
  'if [ "$1" = "--version" ]; then exit 0; fi',
  'echo "$@" >> "$CLAUDE_CALLS"',
  verdict,
].join("\n");

const ALWAYS_CLEAN = "exit 0";
const WARNS_ONLY_UNDER_STRICT = `case " $* " in *" --strict "*) echo "${WARNING}" >&2; exit 1;; esac\nexit 0`;

function withFakeClaude(verdict) {
  const dir = tempDir("gate-plugin-step-");
  put(dir, "plugins/fx/.claude-plugin/plugin.json", MANIFEST);
  put(dir, ".claude-plugin/marketplace.json", CATALOG);
  const bin = fakeBin(tempDir("gate-plugin-bin-"), "claude", claudeBody(verdict));
  const callsDir = tempDir("gate-plugin-calls-");
  put(callsDir, "calls.log", "");
  const calls = join(callsDir, "calls.log");
  const env = { PATH: [bin, process.env.PATH].join(delimiter), CLAUDE_CALLS: calls };
  const callsMade = () => readFileSync(calls, "utf8").split("\n").filter(Boolean);
  return { dir, env, callsMade };
}

test("a manifest that only warns fails the plugin step, because the validator runs with --strict", () => {
  const { dir, env } = withFakeClaude(WARNS_ONLY_UNDER_STRICT);
  const { entry, output } = runPluginStep({ dir, env });
  assert.deepEqual(entry, { name: "plugin", total: 2, failed: 2, skipped: 0 });
  assert.match(output, /plugins\/fx: .*unknown field in plugin\.json/);
  assert.match(output, /^\.: /m);
});

test("every target is validated with --strict, the plugin folder and the marketplace catalog alike", () => {
  const { dir, env, callsMade } = withFakeClaude(ALWAYS_CLEAN);
  runPluginStep({ dir, env });
  const validations = callsMade();
  assert.equal(validations.length, 2);
  for (const call of validations) assert.match(call, /^plugin validate (?:.* )?--strict(?: .*)?$/);
  assert.deepEqual(validations.map((call) => call.split(" ").at(-1)).sort(), [".", "plugins/fx"]);
});

test("a clean manifest passes under --strict", () => {
  const { dir, env } = withFakeClaude(ALWAYS_CLEAN);
  assert.deepEqual(runPluginStep({ dir, env }).entry, { name: "plugin", total: 2, failed: 0, skipped: 0 });
});

test("a missing claude leaves the step unrun, never green", () => {
  const dir = tempDir("gate-plugin-step-");
  put(dir, "plugins/fx/.claude-plugin/plugin.json", MANIFEST);
  const { entry } = runPluginStep({ dir, env: { PATH: tempDir("gate-plugin-empty-") } });
  assert.deepEqual(entry, { name: "plugin", notRun: "claude was not found" });
});
