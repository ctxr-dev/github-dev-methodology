import assert from "node:assert/strict";
import { test } from "node:test";
import { redactText } from "../../plugins/calmer/skills/calmer/scripts/core/drift/redact.mjs";

const WHO = Object.freeze({ home: "/Users/dana", user: "dana" });
const SMALL = 8000;
const LARGE = 64000;
const SAMPLES = 2;
const ALLOWED_GROWTH = 4;

const SHAPES = Object.freeze({
  "one word": (size) => "a".repeat(size),
  "dotted word": (size) => "a.".repeat(size / 2),
  "hyphenated word": (size) => "a-".repeat(size / 2),
  "underscored word": (size) => "a_".repeat(size / 2),
  "keyword run": (size) => "token".repeat(size / 5),
  "address with no end": (size) => `a@${"b-".repeat(size / 2)}`,
  "many at signs": (size) => "a@".repeat(size / 2),
  "tokens glued by hyphens": (size) => "eyJ-".repeat(size / 4),
  "token head with dots": (size) => "eyJaaaaaaaaaaaa.".repeat(size / 16),
  "key prefix run": (size) => `sk-${"-".repeat(size)}`,
});

const timeOf = (text) => {
  const started = performance.now();
  redactText(text, WHO);
  return performance.now() - started;
};

const fastest = (text, enough = 0) => {
  let best = Infinity;
  for (let sample = 0; sample < SAMPLES && best > enough; sample += 1) best = Math.min(best, timeOf(text));
  return best;
};

for (const [name, make] of Object.entries(SHAPES)) {
  test(`redactText takes time in step with the size on ${name}`, () => {
    const small = make(SMALL);
    let smallTotal = 0;
    for (let at = 0; at < LARGE / SMALL; at += 1) smallTotal += fastest(small);
    const budget = Math.max(smallTotal, 1) * ALLOWED_GROWTH;
    assert.ok(fastest(make(LARGE), budget) <= budget, `${name}: eight times the text took far more than eight times as long`);
  });
}

test("a hyphen-glued token run and a mail address that follow a match are still redacted", () => {
  const head = "eyJhbGciOiJIUzI1NiJ9";
  const jwt = `${head}.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlc2lnbmF0dXJl`;
  assert.equal(redactText(`x-${jwt} y`), "x-<token> y");
  assert.equal(redactText(`${head}-${head}-${jwt}`), "<token>");
  assert.equal(redactText("a@b.coX_y@z.com"), "<email><email>");
  assert.equal(redactText("my-api-token=abc and other-secret: xyz"), "my-api-token=<token> and other-secret: <token>");
  assert.equal(redactText("a-token=x"), "a-token=<token>");
});

test("an at sign with no local part is left alone", () => {
  assert.equal(redactText("write @team.example or a @b.com"), "write @team.example or a @b.com");
});
