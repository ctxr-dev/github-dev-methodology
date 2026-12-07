import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMatcher, createEngine, entropy, isPlaceholder, passesFilters } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/engine.mjs";
import { CORE_RULES, DEFAULT_WINDOW } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";

const rule = (overrides = {}) => ({
  id: "t/rule",
  kind: "anchored",
  literals: ["tkn_"],
  regex: "tkn_(?<secret>[a-z0-9]{12})",
  flags: "",
  window: DEFAULT_WINDOW,
  minEntropy: 0,
  minLength: 0,
  ...overrides,
});

function engineOf(t, rules, options = {}) {
  const engine = createEngine({ rules, ...options });
  t.after(() => engine.close());
  return engine;
}

const matches = (patterns, text, options) => {
  const found = [];
  buildMatcher(patterns, options).scan(text, (pattern, end) => found.push([pattern, end]));
  return found;
};

test("the matcher finds nested, overlapping and repeated patterns in one pass", () => {
  assert.deepEqual(matches(["he", "she", "his", "hers"], "ushers"), [[1, 4], [0, 4], [3, 6]]);
  assert.deepEqual(matches(["aa"], "aaaa"), [[0, 2], [0, 3], [0, 4]]);
  assert.deepEqual(matches(["abc", "abc"], "xabc"), [[0, 4], [1, 4]]);
  assert.deepEqual(matches(["ababc"], "abababc"), [[0, 7]]);
});

test("the matcher follows failure links over a long prefix that fails late", () => {
  assert.deepEqual(matches(["aaab"], "aaaaaaab"), [[0, 8]]);
  assert.deepEqual(matches(["aaab", "aab"], "aaab"), [[0, 4], [1, 4]]);
});

test("the matcher folds ASCII case only when asked and keeps other letters apart", () => {
  assert.deepEqual(matches(["token"], "a TOKEN b"), []);
  assert.deepEqual(matches(["token"], "a TOKEN b", { fold: true }), [[0, 7]]);
  assert.deepEqual(matches(["é"], "É", { fold: true }), []);
  assert.deepEqual(matches(["日本"], "x日本y"), [[0, 3]]);
});

test("the matcher refuses an empty pattern and a non-string", () => {
  assert.throws(() => buildMatcher([""]), TypeError);
  assert.throws(() => buildMatcher([5]), TypeError);
});

test("the matcher scans a large text without a hit", () => {
  assert.deepEqual(matches(["-----BEGIN", "ghp_"], "a".repeat(20_000_000)), []);
});

test("a rule whose literal is absent does not run, and a rule whose literal is present does", async (t) => {
  const engine = engineOf(t, [rule(), rule({ id: "t/other", literals: ["zzz_"], regex: "zzz_[a-z]+" })]);
  const result = await engine.scan("nothing here but tkn_abcdefghijkl");
  assert.deepEqual(result.ran, ["t/rule"]);
  assert.equal(result.hits.length, 1);
  assert.deepEqual((await engine.scan("plain text")).ran, []);
});

test("a hit carries the rule, the span and the secret group", async (t) => {
  const engine = engineOf(t, [rule()]);
  const text = "key tkn_abcdefghijkl end";
  const [hit] = (await engine.scan(text)).hits;
  assert.equal(hit.rule.id, "t/rule");
  assert.equal(text.slice(hit.start, hit.end), "tkn_abcdefghijkl");
  assert.equal(text.slice(hit.secretStart, hit.secretEnd), "abcdefghijkl");
  assert.equal(hit.lone, false);
});

test("a hit takes the refine group as its secret, and a secret group wins when a rule has both", async (t) => {
  const engine = engineOf(t, [
    rule({ id: "t/refine", regex: "(^|[^a-z0-9])(?<refine>tkn_[a-z0-9]{12})([^a-z0-9]|$)" }),
    rule({ id: "t/both", literals: ["both_"], regex: "(?<refine>both_)(?<secret>[a-z0-9]{12})" }),
  ]);
  const text = "key tkn_abcdefghijkl end";
  const [hit] = (await engine.scan(text)).hits;
  assert.equal(text.slice(hit.start, hit.end), " tkn_abcdefghijkl ");
  assert.equal(text.slice(hit.secretStart, hit.secretEnd), "tkn_abcdefghijkl");
  const both = "key both_abcdefghijkl end";
  const [second] = (await engine.scan(both)).hits;
  assert.equal(both.slice(second.secretStart, second.secretEnd), "abcdefghijkl");
});

test("a hit of a rule with an unnamed group ends where its last group ends when the rest of the match is only a separator", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/unnamed", regex: "(tkn_[a-z0-9]{12})(?:[\\s;'\"`]|$)" })]);
  for (const [text, separator] of [["key tkn_abcdefghijkl next", " "], ["key tkn_abcdefghijkl;next", ";"], ["key 'tkn_abcdefghijkl'", "'"], ["key tkn_abcdefghijkl\nnext", "\n"]]) {
    const [hit] = (await engine.scan(text)).hits;
    assert.equal(text.slice(hit.start, hit.end), `tkn_abcdefghijkl${separator}`);
    assert.equal(text.slice(hit.secretStart, hit.secretEnd), "tkn_abcdefghijkl");
  }
  const [last] = (await engine.scan("tkn_abcdefghijkl")).hits;
  assert.equal(last.secretEnd - last.secretStart, 16);
});

test("a hit of a rule with an unnamed group keeps text after the group that holds a letter or a digit as part of the secret", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/suffix", regex: "(tkn_)[a-z0-9]{12}-[a-z0-9]{4}" })]);
  const text = "key tkn_abcdefghijkl-wxyz next";
  const [hit] = (await engine.scan(text)).hits;
  assert.equal(text.slice(hit.secretStart, hit.secretEnd), "tkn_abcdefghijkl-wxyz");
});

test("a hit of a rule with an unnamed group keeps a padding or a path character after the group as part of the secret", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/padded", regex: "(tkn_[a-z0-9]{12})={1,2}" }), rule({ id: "t/path", literals: ["pth_"], regex: "(pth_[a-z0-9]{12})/" })]);
  const padded = "key tkn_abcdefghijkl== next";
  const [first] = (await engine.scan(padded)).hits;
  assert.equal(padded.slice(first.secretStart, first.secretEnd), "tkn_abcdefghijkl==");
  const path = "key pth_abcdefghijkl/ next";
  const [second] = (await engine.scan(path)).hits;
  assert.equal(path.slice(second.secretStart, second.secretEnd), "pth_abcdefghijkl/");
});

test("a hit of a rule with no group ends before the white space that closes its match and keeps any other closing character", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/bare", regex: "tkn_[a-z0-9]{12}\\s" }), rule({ id: "t/semicolon", literals: ["smc_"], regex: "smc_[a-z0-9]{12};" })]);
  const text = "key tkn_abcdefghijkl next";
  const [hit] = (await engine.scan(text)).hits;
  assert.equal(text.slice(hit.start, hit.end), "tkn_abcdefghijkl ");
  assert.equal(text.slice(hit.secretStart, hit.secretEnd), "tkn_abcdefghijkl");
  const closed = "key smc_abcdefghijkl; next";
  const [second] = (await engine.scan(closed)).hits;
  assert.equal(closed.slice(second.secretStart, second.secretEnd), "smc_abcdefghijkl;");
});

test("a hit of a rule with several unnamed groups ends where the last one ends", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/parts", regex: "(tkn_)([a-z0-9]{12})[\\s;]" })]);
  const text = "key tkn_abcdefghijkl; next";
  const [hit] = (await engine.scan(text)).hits;
  assert.equal(text.slice(hit.secretStart, hit.secretEnd), "tkn_abcdefghijkl");
});

test("a hit of a rule whose optional group did not take part still has a secret", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/optional", regex: "(tkn_[a-z0-9]{12})(-[a-z0-9]{4})?\\s" })]);
  const text = "key tkn_abcdefghijkl next";
  const result = await engine.scan(text);
  assert.equal(result.complete, true);
  assert.equal(text.slice(result.hits[0].secretStart, result.hits[0].secretEnd), "tkn_abcdefghijkl");
});

test("a case-sensitive rule needs its literal in the same case and a flagged rule does not", async (t) => {
  const engine = engineOf(t, [rule({ literals: ["AKIA"], regex: "AKIA[A-Z0-9]{16}" }), rule({ id: "t/ci", literals: ["akia"], regex: "akia[a-z0-9]{16}", flags: "i" })]);
  const lower = await engine.scan(`akia${"a1".repeat(8)}`);
  assert.deepEqual(lower.ran, ["t/ci"]);
  const upper = await engine.scan(`AKIA${"A1".repeat(8)}`);
  assert.deepEqual(upper.ran.sort(), ["t/ci", "t/rule"]);
});

test("a rule sees 300 characters before the hit and 3,000 after it, and no more", async (t) => {
  const engine = engineOf(t, [rule({ literals: ["zz_"], regex: "BEGIN.{0,5000}zz_.{0,5000}END", flags: "s" })]);
  const fill = (size) => "lorem ipsum dolor ".repeat(Math.ceil(size / 18)).slice(0, size);
  assert.equal((await engine.scan(`BEGIN${fill(250)}zz_${fill(2900)}END`)).hits.length, 1);
  assert.equal((await engine.scan(`BEGIN${fill(400)}zz_${fill(100)}END`)).hits.length, 0);
  assert.equal((await engine.scan(`BEGIN${fill(100)}zz_${fill(3500)}END`)).hits.length, 0);
});

test("windows around two hits that overlap are scanned once and both hits are found", async (t) => {
  const engine = engineOf(t, [rule()]);
  const text = "tkn_abcdefghijkl and tkn_mnopqrstuvwx";
  const { hits } = await engine.scan(text);
  assert.deepEqual(hits.map((hit) => text.slice(hit.start, hit.end)), ["tkn_abcdefghijkl", "tkn_mnopqrstuvwx"]);
});

test("the BLOCK profile never runs a contextual rule and the MASK profile does", async (t) => {
  const engine = engineOf(t, [rule(), rule({ id: "t/ctx", kind: "contextual", literals: ["secret"], regex: "secret=(?<secret>[A-Za-z0-9]{16})", minEntropy: 3, minLength: 12 })]);
  const text = "secret=Ab3dE6gH9jK2mN5p";
  const block = await engine.scan(text, { profile: "block" });
  assert.deepEqual(block.ran, []);
  assert.equal(block.hits.length, 0);
  const mask = await engine.scan(text, { profile: "mask" });
  assert.equal(mask.hits.length, 1);
});

test("a contextual rule drops a placeholder word, a low-entropy value and a short value", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/ctx", kind: "contextual", literals: ["secret"], regex: "secret=(?<secret>[A-Za-z0-9_-]{8,40})", minEntropy: 3, minLength: 12 })]);
  for (const value of ["changeme-changeme", "aaaaaaaaaaaaaaaa", "abcabcabcabc", "Ab3dE6g", "YOUR_SECRET_HERE_12", "password", "example-token-9"]) {
    assert.equal((await engine.scan(`secret=${value}`, { profile: "mask" })).hits.length, 0, value);
  }
  assert.equal((await engine.scan("secret=Ab3dE6gH9jK2mN5p", { profile: "mask" })).hits.length, 1);
});

test("the filters are plain functions with the stated meaning", () => {
  assert.ok(entropy("aaaa") < 0.01);
  assert.ok(entropy("abcdefgh") > 2.9);
  for (const value of ["${TOKEN}", "{{ token }}", "<your-token>", "$API_TOKEN", "xxxxxxxxxxxx", "REDACTED-VALUE", "%s"]) assert.equal(isPlaceholder(value), true, value);
  for (const value of ["Ab3dE6gH9jK2mN5p", "ghp_Zk3Rm7Qp2Xv9Lb4Ns8Td1Wc6Hy0Jf5Ae"]) assert.equal(isPlaceholder(value), false, value);
  assert.equal(passesFilters({ minLength: 4, minEntropy: 0 }, "abcd"), true);
  assert.equal(passesFilters({ minLength: 5, minEntropy: 0 }, "abcd"), false);
  assert.equal(passesFilters({ minLength: 0, minEntropy: 3.5 }, "abababababab"), false);
});

test("a rule that runs past its budget is ended and the scan says it did not finish", async (t) => {
  const engine = engineOf(t, [rule({ id: "t/evil", literals: ["aaa"], regex: "(?:a+)+!" })]);
  const result = await engine.scan(`${"a".repeat(60)}?`, { budget: 300 });
  assert.equal(result.complete, false);
  assert.deepEqual(result.hits, []);
});

test("after a terminated scan the engine starts a new worker and scans normally", async (t) => {
  const engine = engineOf(t, [rule(), rule({ id: "t/evil", literals: ["aaa"], regex: "(?:a+)+!" })]);
  assert.equal((await engine.scan(`${"a".repeat(60)}?`, { budget: 300 })).complete, false);
  const again = await engine.scan("tkn_abcdefghijkl");
  assert.equal(again.complete, true);
  assert.equal(again.hits.length, 1);
});

test("scans that start together are answered in order and each gets its own result", async (t) => {
  const engine = engineOf(t, [rule()]);
  const texts = Array.from({ length: 20 }, (_, index) => `tkn_a${String(index).padStart(10, "0")}z`);
  const results = await Promise.all(texts.map((text) => engine.scan(text)));
  results.forEach((result, index) => assert.equal(texts[index].slice(result.hits[0].secretStart, result.hits[0].secretEnd), `a${String(index).padStart(10, "0")}z`));
});

test("a text with half a million literal hits is scanned within the budget", async (t) => {
  const engine = engineOf(t, [rule()]);
  const result = await engine.scan("tkn_".repeat(500_000));
  assert.equal(result.complete, true);
  assert.equal(result.hits.length, 0);
});

test("a large clean text with a few hits finds each of them", async (t) => {
  const engine = engineOf(t, [rule()]);
  const filler = "lorem ipsum dolor sit amet ".repeat(40_000);
  const text = `${filler}tkn_abcdefghijkl${filler}tkn_mnopqrstuvwx${filler}`;
  const result = await engine.scan(text);
  assert.equal(result.hits.length, 2);
});

test("the PEM rule finds a block and a lone marker, and spans a key longer than any window", async (t) => {
  const engine = engineOf(t, CORE_RULES);
  const body = Array.from({ length: 100 }, (_, index) => `${String(index).padStart(2, "0")}${"A1b2".repeat(15)}`).join("\n");
  const head = "-----BEGIN RSA PRIVATE KEY-----";
  const full = `${head}\n${body}\n-----END RSA PRIVATE KEY-----`;
  assert.ok(full.length > 6000);
  const complete = (await engine.scan(`before\n${full}\nafter`)).hits.find((hit) => hit.rule.id === "calmer/pem");
  assert.equal(complete.lone, false);
  assert.equal(complete.end - complete.start, full.length);
  const lone = (await engine.scan(`${head}\n${body}\nno end line`)).hits.find((hit) => hit.rule.id === "calmer/pem");
  assert.equal(lone.lone, true);
  assert.equal(lone.start, 0);
});

test("a private key marker spelled in lower case or after a carriage return is still found", async (t) => {
  const engine = engineOf(t, CORE_RULES);
  const text = "-----begin openssh private key-----\r\nAAAAB3NzaC1yc2EAAAADAQABAAABAQ\r\n-----end openssh private key-----";
  assert.equal((await engine.scan(text)).hits.filter((hit) => hit.rule.id === "calmer/pem").length, 1);
});

test("zero-length matches do not loop and an empty text has no hit", async (t) => {
  const engine = engineOf(t, [rule({ literals: ["tkn_"], regex: "(?<secret>x*)" })]);
  assert.deepEqual((await engine.scan("tkn_")).hits, []);
  assert.deepEqual((await engine.scan("")).hits, []);
});
