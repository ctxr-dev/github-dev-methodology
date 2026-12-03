import assert from "node:assert/strict";
import { test } from "node:test";
import { joinExample } from "../../tools/secrets/rules.mjs";
import { UNSPLITTABLE, secretSpan, separateExamples } from "../../tools/secrets/separate.mjs";

const rule = (id, regex, example, extra = {}) => ({ id: `x/${id}`, source: "x", tier: 1, literals: extra.literals ?? [id], regex, flags: extra.flags ?? "", examples: [example] });
const halvesOf = (rules) => separateExamples(rules).kept.flatMap((entry) => entry.examples);
const matchesRule = (entry, text) => new RegExp(entry.regex, entry.flags).test(text);

test("a bare token is cut inside the token and neither half matches the rule", () => {
  const token = rule("ghp_", "\\bghp_[A-Za-z0-9]{36}\\b", "ghp_abcdefghijklmnopqrstuvwxyz0123456789");
  const { kept, unsplittable } = separateExamples([token]);
  assert.deepEqual(unsplittable, []);
  const [left, right] = kept[0].examples[0];
  assert.equal(`${left}${right}`, "ghp_abcdefghijklmnopqrstuvwxyz0123456789");
  assert.ok(left.length > 4 && right.length > 4);
  assert.ok(!matchesRule(token, left) && !matchesRule(token, right));
});

test("a keyword rule is cut inside the captured secret and not inside the keyword", () => {
  const secret = ["live_", "0123456789abcdef", "0123456789abcdef012"].join("");
  const keyed = rule("lob", "lob.{0,20}(live_[a-f0-9]{35})", `lob key = ${secret}`);
  const [left, right] = separateExamples([keyed]).kept[0].examples[0];
  assert.ok(left.includes("lob") && left.includes("live_"));
  assert.ok(!left.includes(secret) && !right.includes(secret));
  assert.ok(!/live_[a-f0-9]{35}/.test(left) && !/live_[a-f0-9]{35}/.test(right));
});

test("a cut that leaves a half matching another rule of the set is skipped", () => {
  const owner = rule("xx_", "\\bxx_[a-z]{20}\\b", "xx_abcdefghijklmnopqrst");
  const other = rule("mnop", "mnop[a-z]{3}", "mnopqrs", { literals: ["mnop"] });
  const pairs = halvesOf([owner, other]);
  assert.equal(pairs.length, 2);
  for (const pair of pairs) for (const half of pair) assert.ok(!matchesRule(owner, half) && !matchesRule(other, half));
  assert.equal(joinExample(pairs[0]), "xx_abcdefghijklmnopqrst");
});

test("a half that matches a rule only below its minimum length is not a secret and the cut stays", () => {
  const owner = rule("own_", "\\bown_[a-z]{16}\\b", "own_abcdefghijklmnop kvk=ab");
  const short = { ...rule("kvk", "kvk=[a-z]{2,12}", "kvk=abcdefgh"), tier: 2, minEntropy: 0.1, minLength: 8 };
  const [left, right] = halvesOf([owner, short])[0];
  assert.equal(left, "own_ab");
  assert.ok(matchesRule(short, right));
});

test("a half that a built-in rule of the engine would mask is skipped, so the example is left out", () => {
  const webhook = ["https://hooks.slack.com/services/", "T0AAAA000/B0AAAA000/AAAAAAAAAAAAAAAAAAAAAAAA"].join("");
  const owner = rule("tok_", "\\btok_[a-z]{12}\\b", `tok_abcdefghijkl ${webhook}`);
  const result = separateExamples([owner]);
  assert.deepEqual(result.unsplittable, [{ id: "x/tok_", source: "x" }]);
  assert.deepEqual(result.kept, []);
});

test("the joined text of a pair equals the example it came from, whether it was a string or a pair", () => {
  const stored = rule("abc_", "\\babc_[0-9]{12}\\b", ["abc", "_123456789012"]);
  const plain = rule("def_", "\\bdef_[0-9]{12}\\b", "def_123456789012");
  const pairs = halvesOf([stored, plain]).map(joinExample);
  assert.deepEqual(pairs, ["abc_123456789012", "def_123456789012"]);
});

test("an example that cannot be cut is left out while the other examples of the rule stay", () => {
  const main = { ...rule("r_", "\\br_[0-9]{8}\\b", "r_12345678"), examples: ["r_12345678", "r_00000000"] };
  const zeros = rule("000", "000", "0000");
  const result = separateExamples([main, zeros]);
  assert.deepEqual(result.kept.map((entry) => [entry.id, entry.examples.map(joinExample)]), [["x/r_", ["r_12345678"]], ["x/000", ["0000"]]]);
  assert.deepEqual(result.unsplittable, []);
});

test("a rule none of whose examples can be cut is reported with its id and source", () => {
  const owner = rule("abcdef", "abcdef", "abcdef");
  const catchall = rule("catch", "abc|def", "abcd", { literals: ["abc", "def"] });
  const result = separateExamples([owner, catchall]);
  assert.deepEqual(result.unsplittable, [{ id: "x/abcdef", source: "x" }]);
  assert.deepEqual(result.kept.map((entry) => entry.id), ["x/catch"]);
  assert.match(UNSPLITTABLE, /clear of every rule/);
});

const wrapped = () => [rule("tok_", "\\btok_[a-z]{8}\\b", "bearer tok_abcdefgh"), rule("bearer", "bearer [a-z_]", "bearer x")];

test("a rule whose upstream example cannot be cut falls back to a sampled example and is reported as resampled", () => {
  const result = separateExamples(wrapped(), () => "tok_abcdefgh");
  assert.deepEqual(result.unsplittable, []);
  assert.deepEqual(result.resampled, ["x/tok_"]);
  const entry = result.kept.find((item) => item.id === "x/tok_");
  assert.equal(joinExample(entry.examples[0]), "tok_abcdefgh");
  assert.ok(Array.isArray(entry.examples[0]) && entry.examples.length === 1);
});

test("a rule keeps its upstream examples and is not resampled when one of them can be cut", () => {
  const result = separateExamples([rule("tok_", "\\btok_[a-z]{8}\\b", "tok_abcdefgh")], () => "tok_zzzzzzzz");
  assert.deepEqual(result.resampled, []);
  assert.equal(joinExample(result.kept[0].examples[0]), "tok_abcdefgh");
});

test("without a usable sample the rule is reported unsplittable", () => {
  const failed = [{ id: "x/tok_", source: "x" }];
  assert.deepEqual(separateExamples(wrapped()).unsplittable, failed);
  assert.deepEqual(separateExamples(wrapped(), () => null).unsplittable, failed);
  assert.deepEqual(separateExamples(wrapped(), () => "bearer tok_abcdefgh").unsplittable, failed);
  assert.deepEqual(separateExamples(wrapped(), () => `tok_${"a".repeat(400)}`).unsplittable, failed);
});

test("a cut never falls between the two halves of a surrogate pair", () => {
  const emoji = rule("smile", "smile_\u{1F600}{8}", "smile_\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}", { literals: ["smile_"], flags: "u" });
  const [left, right] = halvesOf([emoji])[0];
  assert.ok(!/[\ud800-\udbff]$/.test(left) && !/^[\udc00-\udfff]/.test(right));
});

const SPANS = [
  ["the whole match when the regex has no group", "ghp_[a-z]{6}", "ghp_abcdef", [0, 10]],
  ["the widest group when the regex has several", "(k)=(v{6})", "k=vvvvvv", [2, 8]],
  ["a group that did not take part is ignored", "(x)?(abc{4})", "abcccc", [0, 6]],
  ["the leftmost match when the text holds two", "a[0-9]{2}", "xa12 a34", [1, 4]],
];

for (const [name, regex, text, expected] of SPANS) {
  test(`secretSpan is ${name}`, () => {
    assert.deepEqual(secretSpan({ regex, flags: "" }, text), expected);
  });
}

test("secretSpan is null when the rule does not match the text", () => {
  assert.equal(secretSpan({ regex: "abc[0-9]", flags: "" }, "xyz"), null);
});
