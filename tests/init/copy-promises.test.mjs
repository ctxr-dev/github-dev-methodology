import assert from "node:assert/strict";
import { test } from "node:test";
import { copy } from "./lib/flow.mjs";

const textOf = (id) => {
  const question = copy().questions.get(id);
  return [question.why, ...(question.extras ?? []), ...question.options.map((option) => option.text)].join("\n");
};

test("R2-SU-2: the AI review question promises no choice for one session, because no flag or command sets one", () => {
  assert.doesNotMatch(textOf("Q4.7"), /for one session|in a session|per session/i);
});

test("R2-SU-5: no permission card promises that pull requests open as drafts, because nothing makes the agent open one", () => {
  assert.doesNotMatch(textOf("Q5.0"), /as drafts?\b|nobody gets a notice/i);
});
