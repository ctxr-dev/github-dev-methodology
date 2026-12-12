import assert from "node:assert/strict";
import { test } from "node:test";
import { peopleWaitTemplate } from "../../plugins/calmer/skills/calmer/scripts/core/watch/people-wait.mjs";
import { approvedItems } from "../init/lib/copy-lint.mjs";

test("the line that the watch prints when only people remain is an item of the approved copy, byte for byte", () => {
  const approved = new Set([...approvedItems().values()].map((text) => text.trim()));
  assert.equal(approved.has(peopleWaitTemplate()), true);
});
