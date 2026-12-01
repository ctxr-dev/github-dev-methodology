import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { ROOT } from "../canary/harness.mjs";

const PLUGIN = join(ROOT, "plugins/calmer");
const COMMAND = join(PLUGIN, "skills/calmer/scripts/commands/contribute.mjs");
const DESCRIPTION = "guide a fix or an issue for Calmer itself back to its project, with a preview at every public step";
const read = (path) => readFileSync(join(PLUGIN, path), "utf8");

test("the Claude slash is explicit only and runs the contribute command", () => {
  const text = read("commands/contribute.md");
  assert.match(text, /^disable-model-invocation: true$/m);
  assert.ok(text.includes("Run `calmer contribute $ARGUMENTS`."));
  assert.ok(text.includes("Never start it unasked and never offer it twice in one session."));
});

test("the Codex skill is explicit only and holds the policy that blocks implicit use", () => {
  assert.match(read("skills/calmer-contribute/SKILL.md"), /^disable-model-invocation: true$/m);
  assert.match(read("skills/calmer-contribute/agents/openai.yaml"), /allow_implicit_invocation: false/);
});

test("the OMP slash is explicit only", () => {
  const entry = JSON.parse(read("commands/omp.json")).commands.find((command) => command.name === "calmer-contribute");
  assert.ok(entry !== undefined);
  assert.equal(entry.explicitOnly, true);
});

test("the three surfaces name the same three forms", () => {
  const hint = "[--from-drift <id>] [--distinct <n>] | start | send [--issue-only] [--apply <id>]";
  assert.ok(read("commands/contribute.md").includes(`argument-hint: "${hint}"`));
  assert.equal(JSON.parse(read("commands/omp.json")).commands.find((command) => command.name === "calmer-contribute").argumentHint, hint);
});

test("the command meta declares all three surfaces and the description of the generated files", { skip: existsSync(COMMAND) ? false : "commands/contribute.mjs is not in this branch yet" }, async () => {
  const { meta } = await import(pathToFileURL(COMMAND).href);
  assert.deepEqual(meta.surfaces, ["claude", "omp", "codex"]);
  assert.equal(meta.description, DESCRIPTION);
  assert.deepEqual(meta.needs, []);
  assert.match(meta.usage, /^calmer contribute \[--from-drift <id>\] \[--distinct <n>\]/);
});
