import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { join } from "node:path";
import { ROOT } from "./lib/tree.mjs";

const DELTA = "openspec/changes/release/specs/release/sequence/spec.md";
const MAIN_SPEC = "openspec/specs/release/sequence/spec.md";
const TOKEN = "The agent's token is narrow and its settings folder is its own";
const DEFAULT_LOGIN = "An admin login in the default folder is a warning, not a refusal";

function requirement(title) {
  const path = existsSync(join(ROOT, DELTA)) ? DELTA : MAIN_SPEC;
  const text = readFileSync(join(ROOT, path), "utf8");
  const heading = `### Requirement: ${title}`;
  const start = text.indexOf(heading);
  assert.notEqual(start, -1, `${path} has no requirement "${title}"`);
  const rest = text.slice(start + heading.length);
  const end = rest.search(/\n### /);
  return (end === -1 ? rest : rest.slice(0, end)).replaceAll("`", "");
}

test("the token requirement does not promise that no admin login stays in the default gh folder or the keychain", () => {
  assert.doesNotMatch(requirement(TOKEN), /no admin login stays/);
});

test("a classic or login token in the settings folder of the agent still fails the first read", () => {
  assert.match(requirement(TOKEN), /GIVEN\*\* a classic or login token in the settings folder of the agent[\s\S]*first token read[\s\S]*THEN\*\* the check fails/);
});

test("an admin login in the default gh folder or the keychain is one warning that states the limit, not a refusal", () => {
  const text = requirement(DEFAULT_LOGIN);
  assert.match(text, /may keep an admin login in the default gh folder or the keychain/);
  assert.match(text, /SHALL print one warning that states the limit and SHALL NOT refuse it/);
  assert.match(text, /THEN\*\* the check prints one warning that states the limit and does not fail/);
});

test("the default login requirement cites D746, which made that login a stated limit", () => {
  assert.match(requirement(DEFAULT_LOGIN), /\*\*Decisions\*\*:[^\n]*\bD746\b/);
});

test("the default login requirement cites D871, which says no spec may promise more than D746", () => {
  assert.match(requirement(DEFAULT_LOGIN), /\*\*Decisions\*\*:[^\n]*\bD871\b/);
});
