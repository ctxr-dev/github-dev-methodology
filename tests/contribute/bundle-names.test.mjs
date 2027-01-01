import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { ISSUE_TEXT, sendWorld } from "./helpers/send-world.mjs";

const WHO = Object.freeze({ home: "/Users/pat", user: "patricia" });
const hidden = (output, hide = ["private-app", "acme"]) => buildBundle({ failing: { command: "x", output } }, { who: WHO, hide }).failing.output;

test("a name of six or more characters is hidden when a digit, an underscore, a dot or a hyphen is glued to it", () => {
  for (const glued of ["private-app2", "private-app_old", "private-app-ledger", "FIX-3-private-app", "9private-app", "PRIVATE-APP7", "private-app.internal"]) {
    assert.equal(hidden(`see ${glued} now`).toLowerCase().includes("private-app"), false, glued);
  }
});

test("a name of six or more characters is kept when a letter is glued to it, which the stated limit says", () => {
  for (const glued of ["private-appx", "xprivate-app", "private-apps"]) assert.equal(hidden(`see ${glued}`).includes("private-app"), true, glued);
});

test("a name of three to five characters keeps the whole token rule, so a digit glued to it is not a name", () => {
  assert.equal(hidden("acme and acme2 and acme_x and acme-x"), "<name> and acme2 and acme_x and <name>-x");
});

test("a name of exactly six characters is held to the letter rule and one of five is not", () => {
  assert.equal(hidden("abcdef9 and abcde9", ["abcdef", "abcde"]), "<name>9 and abcde9");
});

test("a name next to a letter outside ASCII is still hidden, as before", () => {
  assert.equal(hidden("the \u00e9private-app tool and private-app\u00e9"), "the \u00e9<name> tool and <name>\u00e9");
});

test("an issue preview stores the output with the glued names hidden", async (t) => {
  const world = sendWorld(t);
  const output = "failed in private-app2 and private-app_old and FIX-3-private-app";
  const result = await previewSend({ deps: world.deps, key: null, issueOnly: true, text: { ...ISSUE_TEXT, output } });
  const stored = world.fake.stored.get(result.data.previewId);
  assert.equal(stored.body.includes("private-app"), false);
  assert.match(stored.body, /<name>2 and <name>_old and FIX-3-<name>/);
});
