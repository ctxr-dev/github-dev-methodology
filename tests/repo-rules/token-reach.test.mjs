import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const AMEND_DELTA = "openspec/changes/amend-flow-token-reach/specs/process/flow/spec.md";
const MAIN_SPEC = "openspec/specs/process/flow/spec.md";
const HEADING = "### Requirement: The barrier against the agent is on the server";
const WARNED_ONLY = "the default gh folder and the keychain are only warned about";

const read = (path) => readFileSync(join(ROOT, path), "utf8");
const flowSpec = () => read(existsSync(join(ROOT, AMEND_DELTA)) ? AMEND_DELTA : MAIN_SPEC);

function requirement(text) {
  const start = text.indexOf(HEADING);
  assert.notEqual(start, -1, `${HEADING} is missing`);
  const rest = text.slice(start + HEADING.length);
  const end = rest.search(/\n### /);
  return (end === -1 ? rest : rest.slice(0, end)).replaceAll("`", "");
}

test("the barrier requirement of the flow spec states the same limit as the README: the default gh folder and the keychain are warned about", () => {
  assert.ok(read("README.md").includes(WARNED_ONLY), `README.md no longer says "${WARNED_ONLY}"`);
  assert.ok(requirement(flowSpec()).includes(WARNED_ONLY), `the barrier requirement of the flow spec does not say "${WARNED_ONLY}"`);
});

test("the barrier requirement of the flow spec does not promise a guarantee that reaches the default gh folder or the keychain", () => {
  assert.doesNotMatch(requirement(flowSpec()), /guarantee reaches the default gh folder, the keychain and the environment/);
});

test("the barrier requirement of the flow spec cites D746, which made the default login a stated limit", () => {
  assert.match(requirement(flowSpec()), /\*\*Decisions\*\*:[^\n]*\bD746\b/);
});
