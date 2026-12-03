import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { convertRegex } from "../../tools/secrets/convert.mjs";
import { joinExample, sampleFor, splitExample } from "../../tools/secrets/examples.mjs";
import { joinExample as storedJoin, toRule } from "../../tools/secrets/rules.mjs";

const SHARD = new URL("../../../plugins/calmer/skills/calmer/assets/data/secrets/shards/v0.jsonl", import.meta.url);
const V0 = readFileSync(SHARD, "utf8")
  .split("\n")
  .filter((line) => line !== "")
  .map((line) => JSON.parse(line));
const CASES = JSON.parse(readFileSync(new URL("../../fixtures/secrets/converter/cases.json", import.meta.url), "utf8"));

const V0_RULES = 71;
const V0_SAMPLED = 71;
const V0_UNSAMPLED = [];
const UNSAMPLED_CONVERTER_CASES = ["the end of text escape", "the start of text escape", "a Python named group and its reference", "a .NET named group"];

const flagsOf = (rule) => rule.flags ?? "";
const matches = (regex, flags, text) => new RegExp(regex, flags).test(text);
const sampleOf = (rule) => sampleFor(rule.regex, flagsOf(rule));
const sampledRules = () => V0.map((rule) => ({ rule, text: sampleOf(rule) })).filter((entry) => entry.text !== null);

const EXACT = [
  ["a plain literal", "abc", "", "abc"],
  ["escaped punctuation stays literal", "a\\.b\\-c\\/d", "", "a.b-c/d"],
  ["hex, unicode and control escapes", "\\x41\\u0042\\u{43}\\n\\t\\cJ", "u", "ABC\n\t\n"],
  ["an optional part is left out", "xa?y", "", "xy"],
  ["a star repeats zero times", "xa*y", "", "xy"],
  ["a plus repeats once", "xa+y", "", "xay"],
  ["an exact count is used", "xa{3}y", "", "xaaay"],
  ["an open count uses its lower bound", "xa{2,}y", "", "xaay"],
  ["a bounded count uses its lower bound", "xa{2,5}y", "", "xaay"],
  ["a zero count leaves the part out", "xa{0}y", "", "xy"],
  ["a lazy quantifier uses the same count", "xa+?y", "", "xay"],
  ["braces that are not a quantifier are literal", "x{,3}", "", "x{,3}"],
  ["the first alternative of a group is used", "(?:foo|bar)baz", "", "foobaz"],
  ["a capture group is walked like any group", "(foo|bar)(baz)", "", "foobaz"],
  ["a named group is walked like any group", "(?<word>foo|bar)baz", "", "foobaz"],
  ["a top level alternation uses its first branch", "abc|xyz", "", "abc"],
  ["anchors add nothing", "^abc$", "", "abc"],
  ["word boundaries at both ends add nothing", "\\bfoo\\b", "", "foo"],
  ["the multiline flag keeps the anchors satisfied", "^abc$", "m", "abc"],
  ["a branch that is not taken may hold a lookahead", "abc|(?=x)d", "", "abc"],
  ["a part repeated zero times may hold a lookbehind", "a(?:(?<=a)b){0}c", "", "ac"],
  ["the g and y flags change nothing", "a+b", "gy", "ab"],
  ["a count at the length cap is kept", "a{1000}", "", "a".repeat(1000)],
];

for (const [name, regex, flags, expected] of EXACT) {
  test(`sampleFor: ${name}`, () => assert.equal(sampleFor(regex, flags), expected));
}

const SHAPES = [
  ["a range class", "[a-c]{3}", "", /^[a-c]{3}$/],
  ["a negated class", "[^a-zA-Z0-9]{2}", "", /^[^a-zA-Z0-9]{2}$/],
  ["a class with an escape and a dash", "[\\w.-]{4}", "", /^[\w.-]{4}$/],
  ["a negated class with escapes", "[^\\s\"']{6}", "", /^[^\s"']{6}$/],
  ["a digit escape", "\\d{4}", "", /^\d{4}$/],
  ["a non-digit escape", "\\D{2}", "", /^\D{2}$/],
  ["a word escape", "\\w{5}", "", /^\w{5}$/],
  ["a non-word escape", "\\W{2}", "", /^\W{2}$/],
  ["a space escape", "\\s", "", /^\s$/],
  ["a non-space escape", "\\S{3}", "", /^\S{3}$/],
  ["a dot", ".{3}", "", /^.{3}$/],
  ["a class that takes every character", "[^]{2}", "", /^[\s\S]{2}$/],
  ["a Unicode property under the u flag", "\\p{L}{3}", "u", /^\p{L}{3}$/u],
  ["a range class under the i flag", "[a-z]{6}", "i", /^[a-z]{6}$/i],
];

for (const [name, regex, flags, shape] of SHAPES) {
  test(`sampleFor: ${name}`, () => {
    const text = sampleFor(regex, flags);
    assert.equal(typeof text, "string");
    assert.match(text, shape);
  });
}

const UNSAMPLED = [
  ["a positive lookahead", "(?=a)a", ""],
  ["a negative lookahead", "(?!b)a", ""],
  ["a positive lookbehind", "(?<=a)b", ""],
  ["a negative lookbehind", "(?<!a)b", ""],
  ["a numbered backreference", "(a)\\1", ""],
  ["a named backreference", "(?<n>a)\\k<n>", ""],
  ["an anchor that cannot hold", "a$b", ""],
  ["a regex that can only match the empty string", "a*", ""],
  ["the empty regex", "", ""],
  ["an empty first branch", "|abc", ""],
  ["an empty class", "[]", ""],
  ["a class without a printable ASCII member", "[\\u0100-\\u0200]", ""],
  ["a syntax error", "(", ""],
  ["an unknown flag", "a", "z"],
  ["unicode sets mode", "[a-z]", "v"],
  ["a count over the length cap", "a{1001}", ""],
  ["nested counts over the length cap", "(?:a{100}){100}", ""],
];

for (const [name, regex, flags] of UNSAMPLED) {
  test(`sampleFor returns null for ${name}`, () => assert.equal(sampleFor(regex, flags), null));
}

test("sampleFor pads the sample when a word boundary needs a neighbour, with or without the g flag", () => {
  for (const flags of ["", "g"]) {
    const text = sampleFor("\\b-x", flags);
    assert.equal(typeof text, "string");
    assert.ok(text.includes("-x"));
    assert.ok(matches("\\b-x", "", text));
  }
});

test("sampleFor is deterministic and keeps no state between calls", () => {
  const first = sampleFor("[a-z]{5}-[A-Z0-9]{7}");
  sampleFor("[A-Z]{9}");
  assert.equal(sampleFor("[a-z]{5}-[A-Z0-9]{7}"), first);
});

test("sampleFor spreads a class over distinct characters so an entropy filter can pass", () => {
  assert.equal(new Set(sampleFor("[A-Za-z0-9]{36}")).size, 36);
  assert.equal(new Set(sampleFor("[0-9a-f]{32}")).size, 16);
  const mixed = sampleFor("[A-Za-z0-9]{36}");
  for (const kind of [/[a-z]/, /[A-Z]/, /[0-9]/]) assert.match(mixed, kind);
});

test("sampleFor prefers letters and digits and falls back to punctuation only when the class has nothing else", () => {
  assert.match(sampleFor("[^\\s\"']{40}"), /^[A-Za-z0-9]{40}$/);
  assert.match(sampleFor("[._-]{3}"), /^[._-]{3}$/);
});

test("sampleFor output matches what the converter produces for each converter case", () => {
  const unsampled = [];
  for (const entry of CASES.convert) {
    const { regex, flags } = convertRegex(entry.input);
    const text = sampleFor(regex, flags);
    if (text === null) unsampled.push(entry.name);
    else assert.ok(matches(regex, flags, text), entry.name);
  }
  assert.deepEqual(unsampled, UNSAMPLED_CONVERTER_CASES);
});

test("every regex of the v0 shard samples to a matching string or to null, and the sampled count is pinned", (t) => {
  assert.equal(V0.length, V0_RULES);
  const sampled = sampledRules();
  for (const { rule, text } of sampled) assert.ok(matches(rule.regex, flagsOf(rule), text), rule.id);
  t.diagnostic(`${sampled.length} of ${V0.length} v0 regexes sampled`);
  assert.equal(sampled.length, V0_SAMPLED);
  const sampledIds = new Set(sampled.map((entry) => entry.rule.id));
  assert.deepEqual(V0.filter((rule) => !sampledIds.has(rule.id)).map((rule) => rule.id), V0_UNSAMPLED);
});

test("the sample of every v0 regex holds a literal of its rule, so the literal prefilter reaches the regex", () => {
  for (const { rule, text } of sampledRules()) {
    assert.ok(rule.literals.some((literal) => text.includes(literal)), rule.id);
  }
});

test("joinExample is the function that rules.mjs already ships", () => {
  assert.equal(joinExample, storedJoin);
  assert.equal(joinExample(["ab", "cd"]), "abcd");
  assert.equal(joinExample("abcd"), "abcd");
});

const SPLITS = [
  ["abcdef", ["ab", "cdef"]],
  ["abc", ["ab", "c"]],
  ["ab", ["a", "b"]],
  ["a", "a"],
  ["", ""],
  ["\u{1F600}\u{1F600}x", ["\u{1F600}\u{1F600}", "x"]],
];

for (const [text, expected] of SPLITS) {
  test(`splitExample(${JSON.stringify(text)}) is ${JSON.stringify(expected)}`, () => {
    assert.deepEqual(splitExample(text), expected);
    assert.equal(joinExample(splitExample(text)), text);
  });
}

test("splitExample cuts inside every leading literal of three characters or more", () => {
  const [head, tail] = splitExample(sampleFor("abc[0-9]{4}"));
  assert.ok(!head.includes("abc") && !tail.includes("abc"));
});

test("no half of a split v0 sample matches the regex it was sampled for", () => {
  for (const { rule, text } of sampledRules()) {
    const pair = splitExample(text);
    assert.ok(Array.isArray(pair), rule.id);
    assert.equal(joinExample(pair), text, rule.id);
    for (const half of pair) assert.ok(!matches(rule.regex, flagsOf(rule), half), rule.id);
  }
});

test("a split sample is accepted by toRule as an example of the regex it came from", () => {
  for (const { rule, text } of sampledRules()) {
    const built = toRule("v0", { id: rule.id.split("/")[1], regex: rule.regex, flags: rule.flags, examples: [splitExample(text)] });
    assert.equal(joinExample(built.examples[0]), text, rule.id);
  }
});

test("splitExample accepts the stored v0 pairs once they are joined, and cuts them back into two parts", () => {
  for (const rule of V0) {
    for (const stored of rule.examples) {
      const text = joinExample(stored);
      const pair = splitExample(text);
      assert.equal(pair.length, 2, rule.id);
      assert.equal(joinExample(pair), text, rule.id);
    }
  }
});

test("sampleFor gives up on a repetition that needs a very long walk even when it adds no text", () => {
  assert.equal(sampleFor("(?:(?:(?:){1000}){1000}){1000}"), null);
});
