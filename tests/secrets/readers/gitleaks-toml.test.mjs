import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { read } from "../../tools/secrets/readers/gitleaks-toml.mjs";

const CACHE = "/tmp/gdm-secrets-research";
const GITLEAKS_FILE = `${CACHE}/up/gitleaks/config/gitleaks.toml`;
const BETTERLEAKS_FILE = `${CACHE}/files/betterleaks.toml`;

test("reads id, a multi-line literal regex, entropy and keywords", () => {
  const text = [
    'title = "gitleaks config"',
    "",
    "[[rules]]",
    'id = "1password-secret-key"',
    'description = "Uncovered a possible 1Password secret key."',
    "regex = '''\\bA3-[A-Z0-9]{6}-(?:(?:[A-Z0-9]{11})|(?:[A-Z0-9]{6}-[A-Z0-9]{5}))\\b'''",
    "entropy = 3.8",
    'keywords = ["a3-"]',
  ].join("\n");
  assert.deepEqual(read(text, "gitleaks.toml"), [
    { id: "1password-secret-key", regex: "\\bA3-[A-Z0-9]{6}-(?:(?:[A-Z0-9]{11})|(?:[A-Z0-9]{6}-[A-Z0-9]{5}))\\b", entropy: 3.8, keywords: ["a3-"] },
  ]);
});

test("an integer entropy is carried as a number and a missing entropy stays absent", () => {
  const text = ["[[rules]]", 'id = "a-key"', "regex = '''abc_[a-z]{20}'''", "entropy = 3", "[[rules]]", 'id = "b-key"', "regex = '''def_[a-z]{20}'''"].join("\n");
  const [first, second] = read(text, "x.toml");
  assert.equal(first.entropy, 3);
  assert.ok(!("entropy" in second));
  assert.ok(!("keywords" in second));
});

test("a basic string decodes escapes and a literal string keeps backslashes", () => {
  const text = ["[[rules]]", 'id = "basic"', 'regex = "ab\\\\d\\"c\\u0041"', "[[rules]]", 'id = "literal"', "regex = 'ab\\d\"c'"].join("\n");
  const [basic, literal] = read(text, "x.toml");
  assert.equal(basic.regex, 'ab\\d"cA');
  assert.equal(literal.regex, 'ab\\d"c');
});

test("a multi-line basic string trims its first newline and joins escaped line ends", () => {
  const text = ["[[rules]]", 'id = "multi"', 'regex = """', "abc\\", "   def\\", "  ghi", '"""'].join("\n");
  assert.equal(read(text, "x.toml")[0].regex, "abcdefghi\n");
});

test("a multi-line literal string keeps a quote that sits right before the closing quotes", () => {
  const text = ["[[rules]]", 'id = "quoted"', "regex = '''(?:[\\s'\"]|$)['''"].join("\n");
  assert.equal(read(text, "x.toml")[0].regex, "(?:[\\s'\"]|$)[");
  const edge = ["[[rules]]", 'id = "edge"', "regex = '''abc_x''''"].join("\n");
  assert.equal(read(edge, "x.toml")[0].regex, "abc_x'");
});

test("keywords may span lines with comments and a trailing comma", () => {
  const text = ["[[rules]]", 'id = "k"', "regex = '''abc_[a-z]{20}'''", "keywords = [", '    "endpoint=sb://", # first', '    "sharedaccesskey",', "]"].join("\n");
  assert.deepEqual(read(text, "x.toml")[0].keywords, ["endpoint=sb://", "sharedaccesskey"]);
});

test("a comment after a value is ignored", () => {
  const text = ["[[rules]]", 'id = "c" # name', "regex = '''abc_[a-z]{20}''' # pattern", "entropy = 2.5 # bits"].join("\n");
  assert.deepEqual(read(text, "x.toml"), [{ id: "c", regex: "abc_[a-z]{20}", entropy: 2.5 }]);
});

test("the global allowlist and rule allowlists are ignored", () => {
  const text = [
    "[allowlist]",
    'description = "global allow lists"',
    "regexes = [",
    "    '''^true|false|null$''',",
    "]",
    'stopwords = ["abc"]',
    "[[rules]]",
    'id = "with-allow"',
    "regex = '''abc_[a-z]{20}'''",
    'keywords = ["abc_"]',
    "[[rules.allowlists]]",
    'regexTarget = "match"',
    'id = "not-a-rule"',
    "regex = '''should-not-leak'''",
    "regexes = ['''.+EXAMPLE$''']",
    "[[rules]]",
    'id = "after-allow"',
    "regex = '''def_[a-z]{20}'''",
  ].join("\n");
  assert.deepEqual(read(text, "x.toml").map((rule) => rule.id), ["with-allow", "after-allow"]);
  assert.equal(read(text, "x.toml")[0].regex, "abc_[a-z]{20}");
});

test("a path-only rule is skipped and a rule with a regex and a path is kept", () => {
  const text = [
    "[[rules]]",
    'id = "pem-file"',
    "path = '''(?i)\\.pem$'''",
    "[[rules]]",
    'id = "freemius-secret-key"',
    "regex = '''(?i)[\"']secret_key[\"']\\s*=>\\s*[\"'](sk_[\\S]{29})[\"']'''",
    "path = '''(?i)\\.php$'''",
    'keywords = ["secret_key"]',
  ].join("\n");
  const rules = read(text, "x.toml");
  assert.deepEqual(rules.map((rule) => rule.id), ["freemius-secret-key"]);
  assert.ok(!("path" in rules[0]));
});

test("a composite rule with components is skipped", () => {
  const text = [
    "[[rules]]",
    'id = "aikido-client-secret"',
    "regex = '''\\b(AIK_SECRET_[A-Za-z0-9]{40})\\b'''",
    "components = [",
    '    { id = "aikido-client-id", within = "5L" },',
    "]",
    "[[rules]]",
    'id = "plain"',
    "regex = '''abc_[a-z]{20}'''",
    "components = []",
  ].join("\n");
  assert.deepEqual(read(text, "x.toml").map((rule) => rule.id), ["plain"]);
});

test("a multi-line script string that looks like toml does not leak into the rule", () => {
  const text = [
    "[[rules]]",
    'id = "validated"',
    "regex = '''abc_[a-z]{20}'''",
    "validate = '''",
    'let r = http.get("https://example.test", {"Key": finding["secret"]});',
    "[[rules]]",
    'id = "fake"',
    "regex = 'nope'",
    "entropy = 7",
    "'''",
    "filter = '''",
    'entropy(finding["secret"]) < 3.5',
    "'''",
    "[[rules]]",
    'id = "next"',
    "regex = '''def_[a-z]{20}'''",
  ].join("\n");
  assert.deepEqual(read(text, "x.toml"), [
    { id: "validated", regex: "abc_[a-z]{20}" },
    { id: "next", regex: "def_[a-z]{20}" },
  ]);
});

test("an entry that cannot be read is skipped and its neighbours survive", () => {
  const text = [
    "[[rules]]",
    'id = "good-one"',
    "regex = '''abc_[a-z]{20}'''",
    "[[rules]]",
    'id = "broken"',
    "regex = '''abc_[a-z]{20}'''",
    "entropy = 2026-01-01T00:00:00Z",
    "[[rules]]",
    'id = "bad-escape"',
    'regex = "a\\qb"',
    "[[rules]]",
    'id = "no-regex"',
    'keywords = ["abc"]',
    "[[rules]]",
    "regex = '''abc_[a-z]{20}'''",
    "[[rules]]",
    'id = "wrong-types"',
    "regex = 5",
    "[[rules]]",
    'id = "good-two"',
    "regex = '''def_[a-z]{20}'''",
  ].join("\n");
  assert.deepEqual(read(text, "x.toml").map((rule) => rule.id), ["good-one", "good-two"]);
});

test("a file that is not a rules file throws", () => {
  assert.throws(() => read('title = "empty"\n[allowlist]\npaths = []\n', "x.toml"), /rules/);
  assert.throws(() => read('[{"id":"a","regex":"b"}]', "x.json"), /rules/);
  assert.throws(() => read("", "x.toml"), /rules/);
});

test("windows line endings read the same as unix ones", () => {
  const text = ["[[rules]]", 'id = "crlf"', "regex = '''", "abc_[a-z]{20}", "'''"].join("\r\n");
  assert.equal(read(text, "x.toml")[0].regex, "abc_[a-z]{20}\n");
});

test("the cached gitleaks config yields 221 of its 222 rules, skipping the path-only one", () => {
  const text = readFileSync(GITLEAKS_FILE, "utf8");
  const rules = read(text, GITLEAKS_FILE);
  assert.equal(text.match(/^\[\[rules\]\]$/gm).length, 222);
  assert.equal(rules.length, 221);
  assert.equal(new Set(rules.map((rule) => rule.id)).size, 221);
  assert.equal(rules.filter((rule) => "entropy" in rule).length, 130);
  assert.equal(rules.filter((rule) => rule.keywords?.length > 0).length, 221);
});

test("the cached betterleaks config yields 454 of its 496 rules, skipping one path-only and 41 composite rules, and carries no entropy", () => {
  const text = readFileSync(BETTERLEAKS_FILE, "utf8");
  const rules = read(text, BETTERLEAKS_FILE);
  assert.equal(text.match(/^\[\[rules\]\]$/gm).length, 496);
  assert.equal(rules.length, 454);
  assert.equal(new Set(rules.map((rule) => rule.id)).size, 454);
  assert.equal(rules.filter((rule) => "entropy" in rule).length, 0);
});
