import assert from "node:assert/strict";
import { test } from "node:test";
import { NORMAL_FORM_DRIFT, driftRefusal } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/round-apply.mjs";

const NEW_COMMIT = "the branch has a new commit";
const TAIL = ", so nothing was sent. This is the new preview:";
const FORM_SENTENCE = "a reply text has another normal form on this Node than at the preview";

test("R5-OU-27: a divergence of the normal form is named in a sentence of its own and is not a change of the pull request", () => {
  const refusal = driftRefusal([NORMAL_FORM_DRIFT]);
  assert.equal(refusal.head, "calmer: " + FORM_SENTENCE + TAIL);
  assert.equal(refusal.message, FORM_SENTENCE);
});

test("R5-OU-27: a change of the pull request keeps its sentence and a divergence of the normal form is added to it", () => {
  const changed = driftRefusal([NEW_COMMIT]);
  assert.equal(changed.head, "calmer: the pull request changed since the preview (" + NEW_COMMIT + ")" + TAIL);
  assert.equal(changed.message, "the pull request changed since the preview");
  const both = driftRefusal([NEW_COMMIT, NORMAL_FORM_DRIFT]);
  assert.equal(both.head, "calmer: the pull request changed since the preview (" + NEW_COMMIT + "), and " + FORM_SENTENCE + TAIL);
  assert.equal(both.message, "the pull request changed since the preview");
});
