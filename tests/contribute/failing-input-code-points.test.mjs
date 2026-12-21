import assert from "node:assert/strict";
import { test } from "node:test";
import { FAILING_INPUT_LIMIT, failingInputProblem } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/failing-input.mjs";

const EMOJI = "\u{1F600}";

test("a command or an error of 4,096 characters is read when each character takes two UTF-16 units", () => {
  const edge = EMOJI.repeat(FAILING_INPUT_LIMIT);
  assert.equal(edge.length, 2 * FAILING_INPUT_LIMIT);
  assert.equal(failingInputProblem({ command: edge, error: edge }), null);
});

test("a command or an error of 4,097 characters is refused when each character takes two UTF-16 units", () => {
  const edge = EMOJI.repeat(FAILING_INPUT_LIMIT);
  assert.notEqual(failingInputProblem({ command: `${edge}${EMOJI}` }), null);
  assert.notEqual(failingInputProblem({ error: `${edge}${EMOJI}` }), null);
});
