import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { copyItem } from "../authority/lib/copy-kit.mjs";
import { avoidedTerms } from "../init/lib/copy-lint.mjs";
import { ROOT } from "../canary/harness.mjs";

const COPY = join(ROOT, "plugins/calmer/skills/calmer/assets/contribute/copy.json");
const IDS = ["CT-REPORT", "CT-DUPLICATE", "CT-FIX-OR-ISSUE", "CT-OWN-COPY", "CT-SEND", "CT-CLOSED"];
const texts = () => JSON.parse(readFileSync(COPY, "utf8")).texts;

test("the copy asset holds exactly the six approved items", () => {
  assert.deepEqual(Object.keys(texts()), IDS);
});

for (const id of IDS) {
  test(`${id} equals the approved fixture byte for byte`, () => {
    assert.equal(texts()[id], copyItem(id));
  });

  test(`${id} uses none of the banned words`, () => {
    const terms = avoidedTerms().filter((term) => /^[A-Za-z][A-Za-z -]*$/.test(term));
    assert.ok(terms.length > 0, "no banned word was read from the approved copy, so this check would judge nothing");
    const hits = terms.filter((term) => new RegExp(`(?<![A-Za-z])${term}(?![A-Za-z])`, "i").test(texts()[id]));
    assert.deepEqual(hits, []);
  });
}
