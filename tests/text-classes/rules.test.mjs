import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { COMBINING_MARKS_MAX, REFUSED_CLASSES, escapeRefused, findRefused } from "../../plugins/calmer/skills/calmer/scripts/core/text-classes.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const reasons = (text, options) => findRefused(text, options).map((item) => item.reason);
const refused = (text, options) => findRefused(text, options).length > 0;
const plain = { plain: true };
const contract = JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/contracts/text-classes-contract.json"), "utf8"));

test("the module holds the refused classes and the marks cap of the frozen contract", () => {
  assert.deepEqual([...REFUSED_CLASSES], contract.refusedClasses);
  assert.equal(COMBINING_MARKS_MAX, contract.combiningMarksMax);
  assert.equal(contract.allowedSpace, "U+0020");
  assert.deepEqual(contract.joiners, ["U+200C", "U+200D"]);
});

test("a bidirectional override is refused and written as a lowercase escape", () => {
  const text = "ref\u202ename";
  assert.equal(refused(text), true);
  const escaped = escapeRefused(text);
  assert.equal(escaped, "ref\\u202ename");
  assert.equal(escaped.includes("\u202e"), false);
});

test("control, format, separator, private-use and unassigned characters are refused", () => {
  for (const char of ["\u0000", "\u001f", "\u007f", "\u0085", "\u200b", "\u2060", "\ufeff", "\u2028", "\u2029", "\ue000", "\u0378", "\ud800", "\u180e", "\u00ad", "\u{e0041}"]) {
    assert.equal(refused(`a${char}b`), true, `U+${char.codePointAt(0).toString(16)}`);
  }
});

test("each refused class names itself in the reason", () => {
  assert.deepEqual(reasons("\u0000\u202e\u2028\u2029\ue000\u0378\ud800"), ["class:Cc", "class:Cf", "class:Zl", "class:Zp", "class:Co", "class:Cn", "class:Cs"]);
});

test("every space other than U+0020 is refused and U+0020 passes", () => {
  assert.equal(refused("a b"), false);
  for (const char of ["\u00a0", "\u2000", "\u2009", "\u202f", "\u205f", "\u3000", "\u1680", "\t"]) assert.equal(refused(`a${char}b`), true);
  assert.deepEqual(reasons("a\u00a0b"), ["class:Zs"]);
});

test("a line feed and a carriage return are refused", () => {
  assert.equal(refused("a\nb"), true);
  assert.equal(refused("a\rb"), true);
});

test("a base character with four combining marks passes and five are refused", () => {
  const four = `a${"\u0301".repeat(4)}`;
  const five = `a${"\u0301".repeat(5)}`;
  assert.equal(refused(four), false);
  assert.deepEqual(reasons(five), ["marks"]);
  assert.equal(refused(`${four}${four}`), false);
  assert.equal(refused(`${four}b${four}`), false);
});

test("the mark cap counts a run of marks of any kind and refuses each mark past the fourth", () => {
  assert.equal(refused(`a\u0301\u0300\u0903\u20dd\u0651`), true);
  assert.equal(refused(`a\u0301\u0300\u0903\u20dd`), false);
  assert.deepEqual(findRefused(`a${"\u0301".repeat(7)}`).map((item) => item.index), [5, 6, 7]);
});

test("a mark run does not carry over a base character or a refused character", () => {
  assert.equal(refused(`${"\u0301".repeat(4)}a${"\u0301".repeat(4)}`), false);
  assert.equal(refused(`a${"\u0301".repeat(4)} \u0301`), false);
});

test("a joiner passes between two letters, Persian text included, and is refused elsewhere", () => {
  assert.equal(refused("می\u200cخواهم"), false);
  assert.equal(refused("ab\u200dcd"), false);
  assert.equal(refused("می \u200cخواهم"), true);
  assert.equal(refused("\u200cab"), true);
  assert.equal(refused("ab\u200c"), true);
  assert.equal(refused("1\u200c2"), true);
  assert.equal(refused("a\u200c\u200cb"), true);
  assert.deepEqual(reasons("می \u200cخواهم"), ["class:Cf"]);
});

test("a joiner after a letter with its own marks still passes, and one after a digit with marks does not", () => {
  assert.equal(refused("ک\u064e\u200cب"), false);
  assert.equal(refused("1\u0301\u200cb"), true);
});

test("a joiner passes inside an emoji sequence and is refused beside plain text", () => {
  const family = "\u{1F468}\u200d\u{1F469}\u200d\u{1F467}";
  assert.equal(refused(family), false);
  assert.equal(refused("\u{1F468}\ufe0f\u200d\u{1F469}"), false);
  assert.equal(refused("\u{1F9D1}\u{1F3FD}\u200d\u{1F91D}\u200d\u{1F9D1}"), false);
  assert.equal(refused("x\u200d\u{1F469}"), true);
  assert.equal(refused("\u{1F468}\u200d"), true);
  assert.equal(refused("\u{1F468}\u200dx"), true);
  assert.equal(refused("a\u{1F3FD}\u200db"), true);
});

test("the escape function writes astral and lone-surrogate characters as 4-digit lowercase escapes", () => {
  assert.equal(escapeRefused("a\u{F0000}b"), "a\\udb80\\udc00b");
  assert.equal(escapeRefused("a\ud800b"), "a\\ud800b");
  assert.equal(escapeRefused("plain text"), "plain text");
});

test("the escape function writes only the refused marks and keeps the first four", () => {
  assert.equal(escapeRefused(`a${"\u0301".repeat(5)}`), `a${"\u0301".repeat(4)}\\u0301`);
});

test("a ref name with U+202E comes out with the escape and no raw character", () => {
  const out = escapeRefused("feature/\u202egnp.exe");
  assert.equal(out, "feature/\\u202egnp.exe");
  assert.equal(/[\u202e]/.test(out), false);
});

test("findRefused reports where each refused character sits", () => {
  const found = findRefused("ab\u202ecd\u0000");
  assert.deepEqual(found.map((item) => [item.index, item.length, item.reason]), [[2, 1, "class:Cf"], [5, 1, "class:Cc"]]);
  assert.deepEqual(findRefused("a\u{F0000}\u202e").map((item) => [item.index, item.length]), [[1, 2], [3, 1]]);
});

test("a free line refuses every symbol, the listed brackets, a backslash and the pair ampersand-hash", () => {
  for (const char of ["`", "<", ">", "$", "+", "=", "|", "~", "^", "[", "]", "\\", "€", "©", "¬", "°"]) {
    assert.equal(refused(`line ${char} text`, plain), true, char);
  }
  assert.equal(refused("a &# b", plain), true);
  assert.deepEqual(findRefused("a &# b", plain).map((item) => [item.index, item.length, item.reason]), [[2, 2, "pair"]]);
  assert.equal(escapeRefused("a &# b", plain), "a \\u0026\\u0023 b");
  assert.equal(refused("fish & chips #1", plain), false);
  assert.equal(refused("a &# b"), false);
});

test("the pair rule does not hide the character after the pair or swallow a lone ampersand", () => {
  assert.equal(escapeRefused("&#`", plain), "\\u0026\\u0023\\u0060");
  assert.equal(escapeRefused("&&#", plain), "&\\u0026\\u0023");
  assert.equal(refused("a &", plain), false);
});

test("the reason of a plain refusal names the rule", () => {
  assert.deepEqual(reasons("<[😀", plain), ["symbol", "listed", "emoji"]);
});

test("a free line refuses every emoji and keycap, and keeps letters, digits and the punctuation of other scripts", () => {
  assert.equal(refused("done 😀", plain), true);
  assert.equal(refused("1\ufe0f\u20e3", plain), true);
  assert.equal(refused("done \u{1F3FB}", plain), true);
  assert.equal(refused("\u{1F468}\u200d\u{1F469}", plain), true);
  assert.equal(refused("done ‼", plain), true);
  for (const line of ["Hello, world! (ok) {fine} \"quoted\" it's 100%", "¿Qué tal?", "مرحبا، كيف حالك؟", "你好。再见！", "नमस्ते दुनिया", "snake_case-and/path:name;x*y@z", "1. one 2) two #3", "room Ⅳ x²"]) {
    assert.equal(refused(line, plain), false, line);
  }
});

test("a free line keeps the base rules: marks cap, odd spaces and control characters still apply", () => {
  assert.equal(refused(`a${"\u0301".repeat(5)}`, plain), true);
  assert.equal(refused("a\u00a0b", plain), true);
  assert.equal(refused("a\nb", plain), true);
  assert.equal(refused("می\u200cخواهم", plain), false);
});

test("a free line of one script with its own punctuation passes and the same text with a backtick does not", () => {
  assert.equal(refused("سلام، دنیا؛ خوبی؟", plain), false);
  assert.equal(refused("سلام، `دنیا", plain), true);
});

test("every input must be a string", () => {
  assert.throws(() => findRefused(5), TypeError);
  assert.throws(() => escapeRefused(null), TypeError);
});

test("an empty text has no finding", () => {
  assert.deepEqual(findRefused(""), []);
  assert.equal(escapeRefused(""), "");
});

test("a huge text is judged in linear time", () => {
  const started = Date.now();
  assert.equal(refused("a".repeat(2_000_000)), false);
  assert.equal(refused(`${"a\u0301".repeat(500_000)}\u202e`), true);
  assert.equal(refused("é".repeat(1_000_000), plain), false);
  assert.ok(Date.now() - started < 10_000);
});

test("a long run of marks before many joiners stays linear", () => {
  const started = Date.now();
  const text = `a${"\u0301".repeat(200_000)}${"\u200c".repeat(100_000)}`;
  assert.equal(refused(text), true);
  assert.ok(Date.now() - started < 10_000);
});

test("every Unicode scalar value gets a verdict without throwing", () => {
  let refusedCount = 0;
  for (let code = 0; code <= 0x10ffff; code += 7) {
    const text = code >= 0xd800 && code <= 0xdfff ? String.fromCharCode(code) : String.fromCodePoint(code);
    if (refused(text) || refused(text, plain)) refusedCount += 1;
  }
  assert.ok(refusedCount > 1000);
});
