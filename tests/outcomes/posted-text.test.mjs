import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPostedText, loadPostedStyle, postedRules, renderPosted } from "../../plugins/calmer/skills/calmer/scripts/core/posted-text.mjs";

const style = loadPostedStyle();
const reply = postedRules(style, "reply");
const contribution = postedRules(style, "contribution");
const context = { repoUrl: "https://github.com/o/r", upstreamUrls: ["https://github.com/up/stream", "https://example.org/changelog"], mentions: [], assertSendable: async () => {} };
const LEAD = "Fixed in [abc1234](https://github.com/o/r/commit/abc1234def5678): ";
const check = (text, rules = reply, extra = {}) => checkPostedText(text, rules, { ...context, ...extra });
const problemsOf = async (text, rules, extra) => (await check(text, rules, extra)).problems;
const refuses = async (text, pattern, rules, extra) => assert.match((await problemsOf(text, rules, extra)).join("\n"), pattern, text);

test("a plain reply with a linked reference is accepted and the NFC text comes back", async () => {
  const found = await check(LEAD + "Moved the null check before the loop.");
  assert.deepEqual([found.ok, found.problems], [true, []]);
  assert.equal((await check(LEAD + "Caf\u0065\u0301 is fixed.")).text, LEAD + "Caf\u00e9 is fixed.");
  assert.equal((await check("Not changed: line one.\r\n")).text, "Not changed: line one.\n");
});

test("a secret is refused before any style rule speaks", async () => {
  const refusing = async () => {
    throw new Error("refusing to send: 1 possible secret found");
  };
  const found = await check("URGENT!!! Sure, ghp_x", reply, { assertSendable: refusing });
  assert.deepEqual(found.problems, ["refusing to send: 1 possible secret found"]);
});

test("the real secret check refuses a token in a reply", async () => {
  const token = "gh" + "p_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
  const found = await checkPostedText("Not changed: the token is " + token + ".", reply, { repoUrl: context.repoUrl });
  assert.equal(found.ok, false);
  assert.match(found.problems[0], /secret|cannot-check|cannot run/);
});

test("style rules: bang, emoji, shouting, filler openers, sentences and length", async () => {
  await refuses("Not changed: it works!", /exclamation/);
  await refuses("Not changed: it works \u{1F680}.", /emoji/);
  await refuses("Not changed: this is URGENT.", /shouted word URGENT/);
  assert.equal((await check("Not changed: the JSON stays.")).ok, true);
  await refuses("Sure, done.", /filler sure/);
  await refuses("Great catch.", /filler great/);
  await refuses("Not changed: one. Two.", /2 sentences/);
  await refuses("Not changed: " + "word ".repeat(41).trim() + ".", /more than 40 words/);
  await refuses("Not changed: " + "a".repeat(430) + ".", /characters, at most 420/);
});

test("a bare reference is refused in every spelling", async () => {
  for (const text of ["Fixed in abc1234def: done.", "Not changed: see #12.", "Not changed: see src/a.mjs:12.", "Not changed: see o/r#5.", "Not changed: see GH-7.", "Not changed: see www.example.com.", "Not changed: ask a@b.co.", "Not changed: use mailto:a@b.co now.", "Not changed: see <b>x</b>."]) {
    assert.equal((await check(text)).ok, false, text);
  }
  assert.equal((await check("Not changed: " + "defaced".repeat(1) + " is a word.")).ok, true);
  assert.equal((await check("Not changed: raised to 1000000.")).ok, true);
});

test("links are judged on the normalised path of this repository only", async () => {
  for (const url of ["https://evil.example/o/r", "https://github.com/o/r/../x", "https://github.com/o/rx", "https://github.com/o/r%2e%2e/x", "http://github.com/o/r", "https://u:p@github.com/o/r", "https://github.com/o%2Fr/x", "https://GITHUB.com.evil.example/o/r"]) {
    assert.equal((await check("Not changed: see [here](" + url + ")")).ok, false, url);
    assert.equal((await check("Not changed: see " + url)).ok, false, url);
  }
  assert.equal((await check("Not changed: see [here](https://github.com/o/r/pull/3)")).ok, true);
  assert.equal((await check("Not changed: see https://github.com/o/r/pull/3")).ok, true);
  await refuses("Not changed: see [x](javascript:alert1)", /not https|cannot be read/);
  await refuses("Not changed: see [x](../y)", /cannot be read/);
});

test("a fullwidth or folded spelling is judged by what it folds to", async () => {
  await refuses("Not changed: see \uFF57\uFF57\uFF57\uFF0Eevil\uFF0Ecom", /www/);
  await refuses("Not changed: ask \uFF20dana", /mentions @dana/);
  await refuses("Not changed.\n\uFF40\uFF40\uFF40\nx\n\uFF40\uFF40\uFF40", /fenced block is not allowed/);
  await refuses("Not changed: see \uFF48\uFF54\uFF54\uFF50\uFF53\uFF1A\uFF0F\uFF0Fevil.example/x", /outside the allowed places/);
});

test("a mention is refused unless it is on the allowed list", async () => {
  await refuses("Not changed: ask @dana.", /mentions @dana/);
  assert.equal((await check("Not changed: ask @dana.", reply, { mentions: ["Dana"] })).ok, true);
  await refuses("Not changed: ask @dana.", /mentions @dana/, reply, { mentions: ["octo"] });
});

test("hidden characters are refused and joiners are allowed only between letters", async () => {
  for (const char of ["\u200B", "\u00A0", "\u2028", "\u202E", "\u0000", "\u2003", "\uE000"]) await refuses("Not changed: a" + char + "b.", /not allowed/);
  assert.equal((await check("Not changed: a\u200Db.")).ok, true);
  await refuses("Not changed: a \u200Db.", /not allowed/);
  await refuses("Not changed: x" + "\u0301".repeat(5) + ".", /not allowed/);
});

test("the contribution set keeps markdown, one short fence, upstream links and the AI line", async () => {
  const body = "Adds a retry.\nSee [the changelog](https://example.org/changelog/v2).\n```\nerror: boom\n```\nWritten with AI assistance.";
  assert.deepEqual((await check(body, contribution)).problems, []);
  await refuses(body.replace("Written with AI assistance.", "Done."), /required line is missing/, contribution);
  await refuses(body.replace("error: boom", "error: boom\n".repeat(21)), /longer than 20 lines/, contribution);
  await refuses(body + "\n```\nx\n```", /2 fenced blocks/, contribution);
  await refuses(body.replace("https://example.org/changelog/v2", "https://evil.example/x"), /outside the allowed places/, contribution);
  await refuses(body.replace("```\nerror: boom\n```", "```\nerror: boom"), /not closed/, contribution);
  assert.equal(reply.fences, 0);
});

test("a seeded failing text fails the runtime grammar", async () => {
  const seeded = "URGENT!!! Sure, I have definitely fixed every single one of the many problems that you pointed out in the long review across all of the files that were changed in this pull request today and yesterday and all of the tests that cover the code that was touched in the second round of work.";
  const found = await check(seeded);
  assert.equal(found.ok, false);
  assert.match(found.problems.join("\n"), /shouted word URGENT/);
  assert.match(found.problems.join("\n"), /exclamation/);
  assert.match(found.problems.join("\n"), /filler/);
  assert.match(found.problems.join("\n"), /more than 40 words/);
});

test("templates render with their values and refuse a missing one", () => {
  assert.equal(renderPosted("Not changed: {line}", { line: "x" }), "Not changed: x");
  assert.throws(() => renderPosted("Not changed: {line}", {}), /needs a value for line/);
  assert.throws(() => postedRules(style, "nothing"), /no posted-text rule set/);
});

test("a non-string text is refused and rules come from the data file", async () => {
  assert.equal((await checkPostedText(undefined, reply, context)).ok, false);
  assert.equal(reply.maxLength, style.rules.reply.maxLength);
  assert.deepEqual(reply.allowedCapitals, style.allowedCapitals);
});
