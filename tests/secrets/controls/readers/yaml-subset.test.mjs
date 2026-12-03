import assert from "node:assert/strict";
import { test } from "node:test";
import { YamlError, parse, sequenceEntries } from "../../../tools/secrets/readers/yaml-subset.mjs";

test("block mappings nest by indentation", () => {
  assert.deepEqual(parse("a: 1\nb:\n  c: x\n  d: [p, 'q', \"r\"]\n"), { a: 1, b: { c: "x", d: ["p", "q", "r"] } });
});

test("a sequence may sit at the indentation of its key", () => {
  assert.deepEqual(parse("rules:\n- name: one\n  id: a\n- name: two\n  id: b\nafter: 1\n"), {
    rules: [{ name: "one", id: "a" }, { name: "two", id: "b" }],
    after: 1,
  });
});

test("an indented sequence under a key and nested keys inside its items", () => {
  assert.deepEqual(parse("k:\n  - a: 1\n    b:\n      - x\n      - y\n  - z\n"), { k: [{ a: 1, b: ["x", "y"] }, "z"] });
});

test("plain scalars keep colons without a following space, hashes without a leading space and urls", () => {
  assert.deepEqual(parse("- https://a.example/p#frag\n- k:v\n- text # comment\n"), ["https://a.example/p#frag", "k:v", "text"]);
});

test("plain scalar types follow the core schema", () => {
  assert.deepEqual(parse("a: 3.5\nb: 7\nc: true\nd: null\ne: ~\nf:\ng: 1.2.3\nh: yes\n"), {
    a: 3.5, b: 7, c: true, d: null, e: null, f: null, g: "1.2.3", h: "yes",
  });
});

test("single quoted scalars double their quote and keep backslashes", () => {
  assert.deepEqual(parse("- 'it''s \\d+'\n- ''\n"), ["it's \\d+", ""]);
});

test("double quoted scalars decode escapes", () => {
  assert.deepEqual(parse('- "a\\tb\\n\\"c\\" \\x41\\u00e9\\\\"\n'), ['a\tb\n"c" Aé\\']);
});

test("an unknown double quote escape is an error", () => {
  assert.throws(() => parse('- "a\\qb"\n'), YamlError);
});

test("an unterminated quote is an error", () => {
  assert.throws(() => parse("- 'abc\n  def'\n"), YamlError);
});

test("a literal block keeps line breaks, inner indentation and a single final break", () => {
  assert.deepEqual(parse("p: |\n  (?x)\n  a\n    b\n\n  c\n\nq: 1\n"), { p: "(?x)\na\n  b\n\nc\n", q: 1 });
});

test("a strip literal block drops the final break", () => {
  assert.deepEqual(parse("- |-\n   one\n   two\n- next\n"), ["one\ntwo", "next"]);
});

test("a literal block keeps a hash line and a dash line as text", () => {
  assert.deepEqual(parse("- |\n    # note\n    - not an item\n    k: v\n- after\n"), ["# note\n- not an item\nk: v\n", "after"]);
});

test("a folded block joins lines with spaces and keeps blank lines and indented lines", () => {
  assert.deepEqual(parse("d: >\n  one\n  two\n\n  three\n    four\n  five\ne: >-\n  x\n  y\n"), {
    d: "one two\nthree\n  four\nfive\n",
    e: "x y",
  });
});

test("comment lines and blank lines between entries are ignored", () => {
  assert.deepEqual(parse("# head\na: 1\n\n  # inner\nb: 2\n"), { a: 1, b: 2 });
});

test("a sequence item that holds a nested sequence", () => {
  assert.deepEqual(parse("- - a\n  - b\n- c\n"), [["a", "b"], "c"]);
});

test("flow sequences accept empty, spaced and trailing comma forms", () => {
  assert.deepEqual(parse("a: []\nb: [ ]\nc: [x, ]\nd: [200, 'a, b']\n"), { a: [], b: [], c: ["x"], d: [200, "a, b"] });
});

test("unsupported syntax is rejected", () => {
  for (const text of ["a: &x 1\n", "a: *x\n", "a: !tag b\n", "a: {b: 1}\n", "a: [[1]]\n", "a: |2\n   x\n", "a: |+\n  x\n", "\ta: 1\n"]) {
    assert.throws(() => parse(text), YamlError, JSON.stringify(text));
  }
});

test("a bad indentation is an error", () => {
  assert.throws(() => parse("a: 1\n  b: 2\n"), YamlError);
});

test("sequenceEntries parses each entry on its own and reports the bad ones", () => {
  const text = "rules:\n- id: a\n  x: &anchor 1\n- id: b\n  y: |\n    t\n- id: c\n";
  const entries = sequenceEntries(text, "rules");
  assert.equal(entries.length, 3);
  assert.ok(entries[0].error instanceof YamlError);
  assert.deepEqual(entries[1].value, { id: "b", y: "t\n" });
  assert.deepEqual(entries[2].value, { id: "c" });
});

test("sequenceEntries accepts items indented under the key", () => {
  const entries = sequenceEntries("rules:\n  - id: a\n    z: |\n      q\n  - id: b\n", "rules");
  assert.deepEqual(entries.map((entry) => entry.value), [{ id: "a", z: "q\n" }, { id: "b" }]);
});

test("sequenceEntries reads a root sequence when no key is given", () => {
  assert.deepEqual(sequenceEntries("- name: a\n- name: b\n").map((entry) => entry.value), [{ name: "a" }, { name: "b" }]);
});

test("sequenceEntries throws when the layout is not a keyed list", () => {
  assert.throws(() => sequenceEntries("other: 1\n", "rules"), YamlError);
  assert.throws(() => sequenceEntries("rules:\n  a: 1\n", "rules"), YamlError);
  assert.throws(() => sequenceEntries("a: 1\n"), YamlError);
});

test("a block scalar that ends the file without a line break keeps no final break", () => {
  assert.deepEqual(parse("- |\n  a\n  b"), ["a\nb"]);
  assert.deepEqual(parse("- |\n  a\n  b\n"), ["a\nb\n"]);
});

test("a plain scalar on its own lines under an empty key folds into one line", () => {
  assert.deepEqual(parse("p: \n  (?xi)\n  \\b\n  (a)\nq: 1\n"), { p: "(?xi) \\b (a)", q: 1 });
});
