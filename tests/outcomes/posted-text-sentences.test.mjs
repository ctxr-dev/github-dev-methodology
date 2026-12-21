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
  for (const text of ["Not changed: the file is notes.txt now.", "Not changed: the U.S.Army base is kept.", "Not changed: J.Smith wrote it.", "Not changed: version 1.5 is kept.", "Not changed: kept it.", "Not changed: kept it\u3002"]) assert.equal(await problemsOf(text), "", text);
});

test("an abbreviation, an ellipsis before a lower case word and a dotted name are not sentence breaks", async () => {
  const one = [
    "Not changed: used e.g. a map instead of a list.", "Not changed: used a map, i.e. a hash table, instead.", "Not changed: the U.S. spelling is kept.", "Not changed: Dr. Smith wrote the helper.",
    "Not changed: wait... the loop needs it first.", "Not changed: call foo.Bar() later.", "Not changed: call foo.bar.Baz() later.", "Not changed: uses ASP.NET Core.", "Not changed: the api.example.Test endpoint is gone.",
    "Not changed: version v2.0.0 on Node 22.22.3 and core.mjs stay.", "Not changed: see https://github.com/o/r/blob/v1.2.3/Core.Mjs for it.",
  ];
  for (const text of one) assert.equal(await problemsOf(text), "", text);
});

test("two real sentences are still two sentences next to an abbreviation or a dotted name", async () => {
  const two = [
    "Not changed: used e.g. a map. Then renamed it.", "Not changed: kept it.Then renamed it.", "Not changed: kept foo.bar. Then renamed it.", "Not changed: used the U.S. Then renamed it.",
    "Not changed: kept it... Then renamed it.", "Not changed: kept it.) Then renamed it.", "Not changed: kept it.\" Then renamed it.", "Not changed: kept it\u061F Then renamed it.",
  ];
  for (const text of two) assert.match(await problemsOf(text), /2 sentences/, text);
});
