import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPostedText, loadPostedStyle, postedRules } from "../../plugins/calmer/skills/calmer/scripts/core/posted-text.mjs";

const reply = postedRules(loadPostedStyle(), "reply");
const context = { repoUrl: "https://github.com/o/r", upstreamUrls: [], mentions: [], assertSendable: async () => {} };
const problemsOf = async (text) => (await checkPostedText(text, reply, context)).problems.join("\n");

test("a second sentence glued to the full stop is counted as a second sentence", async () => {
  for (const text of ["Not changed: kept it.Also changed the rest", "Not changed: kept it?Also changed the rest"]) assert.match(await problemsOf(text), /2 sentences/, text);
});

test("a second sentence after a full-width full stop is counted as a second sentence", async () => {
  for (const text of ["Not changed: kept it\u3002Also changed the rest", "Not changed: kept it\uFF1FAlso changed the rest", "Not changed: kept it\uFF01Also changed the rest"]) assert.match(await problemsOf(text), /2 sentences/, text);
});

test("one sentence stays one sentence: a dotted name, an abbreviation, a version, a closing full stop and a closing full-width stop", async () => {
  for (const text of ["Not changed: the file is notes.txt now.", "Not changed: the U.S.Army base is kept.", "Not changed: version 1.5 is kept.", "Not changed: kept it.", "Not changed: kept it\u3002"]) assert.equal(await problemsOf(text), "", text);
});
