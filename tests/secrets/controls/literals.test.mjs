import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_LITERALS, requiredLiterals, shortestMatch } from "../../tools/secrets/literals.mjs";

const words = (count) => Array.from({ length: count }, (_, at) => String(100 + at));

const HEX = [..."0123456789abcdef"];

const CASES = [
  ["a short prefix is widened by a small class", "\\bSK[0-9a-f]{32}\\b", "", HEX.map((char) => `SK${char}`)],
  ["a short prefix is widened by a mixed case hex class", "SK[0-9a-fA-F]{32}", "", [..."0123456789ABCDEFabcdef"].map((char) => `SK${char}`)],
  ["a short prefix is not widened by a class that is too large", "SK[a-z0-9]{4}", "", []],
  ["a short prefix is not widened by a negated class", "SK[^a]{4}", "", []],
  ["a case insensitive class counts each letter once", "sk[0-9a-f]{32}", "i", HEX.map((char) => `sk${char}`)],
  ["a class at the start is never widened", "[0-9a-f]ab", "", []],
  ["a prefix before a class", "\\bghp_[A-Za-z0-9]{36}\\b", "", ["ghp_"]],
  ["an alternation followed by text joins into whole prefixes", "(?:ghp|gho)_[a-z]{10}", "", ["ghp_", "gho_"]],
  ["top level alternatives each give a literal", "abcd|wxyz[0-9]+", "", ["abcd", "wxyz"]],
  ["a literal shorter than three characters is not enough", "ab[a-z0-9]{3}", "", []],
  ["an optional character ends a run", "key=\\.abc?d[0-9]", "", ["key=.ab"]],
  ["a nested quantified group still leaves a later run", "(a+)+@@@", "", ["@@@"]],
  ["a literal inside a named group counts", "(?<value>pypi-[0-9A-Za-z_-]{150,255})", "", ["pypi-"]],
  ["a literal inside a capturing group counts", "(AKIA[0-9A-Z]{16})", "", ["AKIA"]],
  ["one short alternative leaves no literal", "(?:ab|abcd)[a-z0-9]+", "", []],
  ["an optional group is not required", "(?:secret)?[a-z0-9]{32}", "", []],
  ["a group repeated at least once is required", "(?:secret)+[0-9]{4}", "", ["secret"]],
  ["a lookahead is not part of the match", "(?=secret)[a-z]{8}", "", []],
  ["a lookbehind is not part of the match", "(?<=token=)[a-z0-9]{32}", "", []],
  ["a hex escape is read as its character", "\\x41KIA[0-9]{16}", "", ["AKIA"]],
  ["a tab splits a run and the longer printable part is kept", "abc\\tdefg", "", ["defg"]],
  ["an alternative without a literal leaves none", "abcd|[0-9]{3}", "", []],
  ["the longest run wins over a shorter one", "ab[0-9]{3}wxyz", "", ["wxyz"]],
  ["escaped punctuation is literal text", "\\.example\\.com/[a-z]{4}", "", [".example.com/"]],
  ["a literal over 64 characters is cut to 64", `${"a".repeat(70)}[0-9]`, "", ["a".repeat(64)]],
  ["a words group before a class gives each word", "(?:key|token|secret)[=:][a-z0-9]{20}", "", ["key", "token", "secret"]],
  ["a class is never a literal", "[Ss]ecret[0-9]{8}", "", ["ecret"]],
  ["a back reference ends a run", "abcd(x)\\1efgh", "", ["abcdx"]],
  ["an unbalanced pattern has no literal", "abcd(", "", []],
  ["a unicode property is a class with the u flag", "\\p{L}abcd", "u", ["abcd"]],
  ["a property escape is plain text without the u flag", "\\p{L}abcd", "", ["p{L}abcd"]],
  ["as many alternatives as a rule may list are all kept", `(?:${words(MAX_LITERALS).join("|")})[a-z]+`, "", words(MAX_LITERALS)],
  ["more alternatives than a rule may list leave none", `(?:${words(MAX_LITERALS + 1).join("|")})[a-z]+`, "", []],
];

for (const [name, regex, flags, expected] of CASES) {
  test(`required literals: ${name}`, () => {
    assert.deepEqual(requiredLiterals(regex, flags), expected);
  });
}

test("required literals: every literal set is text that every match must contain", () => {
  const samples = [
    ["(?:ghp|gho)_[a-z]{10}", ["ghp_abcdefghij", "gho_abcdefghij"]],
    ["(?:key|token|secret)[=:][a-z0-9]{20}", ["key=abcdefghij0123456789", "secret:abcdefghij0123456789"]],
    ["(?<value>pypi-[0-9A-Za-z_-]{150,255})", [`pypi-${"a".repeat(150)}`]],
  ];
  for (const [regex, texts] of samples) {
    const literals = requiredLiterals(regex);
    for (const text of texts) {
      assert.ok(new RegExp(regex).test(text), regex);
      assert.ok(
        literals.some((literal) => text.includes(literal)),
        `${regex} on ${text}`,
      );
    }
  }
});

const SHORTEST = [
  ["a plain word", "discord", "", 7],
  ["a prefix and a counted class", "\\bghp_[A-Za-z0-9]{36}\\b", "", 40],
  ["the shortest alternative", "abc|abcdefgh", "", 3],
  ["an optional part adds nothing", "abcd(?:efgh)?", "", 4],
  ["a lookahead adds nothing", "(?=secret)abcd", "", 4],
  ["a nested count multiplies", "(?:ab){3}c", "", 7],
];

for (const [name, regex, flags, expected] of SHORTEST) {
  test(`shortest match: ${name}`, () => {
    assert.equal(shortestMatch(regex, flags), expected);
  });
}

test("shortest match: a pattern the parser cannot read is never called short", () => {
  assert.equal(shortestMatch("abcd(", ""), Infinity);
});
