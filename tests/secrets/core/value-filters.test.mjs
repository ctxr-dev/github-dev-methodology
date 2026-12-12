import assert from "node:assert/strict";
import { test } from "node:test";
import { createEngine, passesFilters } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/engine.mjs";
import { CORE_RULES } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { body, v0Masker } from "./maskers.mjs";

const KEY_CHARS = 1600;
const COLUMNS = 64;
const PLANTED = ["fake", "FaKe", "FAKE", "example", "Placeholder", "changeme", "yourToken", "REDACTED", "dummy", "Sample", "insert", "Replace", "xxxxxx"];
const PLACES = [0, 330, 1576];
const SHAPES = ["fake", "FaKe", "changeme-changeme", "REDACTED", "xxxxxxxxxxxx", "AAAAAAAAAAAA", "${TOKEN}", "<your-token>", "$API_TOKEN"];

const engineOf = (t, rules) => {
  const engine = createEngine({ rules });
  t.after(() => engine.close());
  return engine;
};

const wrapped = (text) => text.match(new RegExp(`.{1,${COLUMNS}}`, "g")).join("\n");

function keyWith(word, at) {
  const plain = body(KEY_CHARS);
  return `${plain.slice(0, at)}${word}${plain.slice(at + word.length)}`;
}

const pem = (inner) => `-----BEGIN RSA PRIVATE KEY-----\n${inner}\n-----END RSA PRIVATE KEY-----`;
const jwtWith = (word) => ["eyJhbGciOiJIUzI1NiJ9", `eyJzdWIiOiJ${word}ZXN0`, `c2lnbmF0dXJl${word}VGFpbDAxMjM0NTY3`].join(".");

test("a core rule that declares no value filter keeps every value, a placeholder word and a run of one character included", () => {
  for (const value of SHAPES) assert.equal(passesFilters({ kind: "core", minEntropy: 0, minLength: 0 }, value), true, value);
});

test("a core rule that declares a filter, an anchored rule and a contextual rule still drop a placeholder", () => {
  for (const value of SHAPES) {
    assert.equal(passesFilters({ kind: "contextual", minEntropy: 0, minLength: 0 }, value), false, `contextual ${value}`);
    assert.equal(passesFilters({ kind: "anchored", minEntropy: 0, minLength: 0 }, value), false, `anchored ${value}`);
  }
  assert.equal(passesFilters({ kind: "core", minEntropy: 0, minLength: 6 }, "changeme-changeme"), false);
  assert.equal(passesFilters({ kind: "core", minEntropy: 2.5, minLength: 0 }, "REDACTED-VALUE"), false);
  assert.equal(passesFilters({ kind: "core", minEntropy: 0, minLength: 12 }, "short-value"), false);
});

test("an anchored rule with a registered vendor prefix keeps a value that starts with it, a placeholder word included, and keeps the length and entropy it declares", () => {
  const vendor = { kind: "anchored", prefix: "ghp_", minEntropy: 0, minLength: 0 };
  for (const word of ["fake", "FaKe", "example", "changeme", "REDACTED", "xxxxxxxxxxxx", "AAAAAAAAAAAA"]) assert.equal(passesFilters(vendor, `ghp_${word}`), true, word);
  assert.equal(passesFilters({ ...vendor, minLength: 12 }, "ghp_fake"), false);
  assert.equal(passesFilters({ ...vendor, minEntropy: 2.5 }, "ghp_AAAAAAAAAAAA"), false);
});

test("an anchored rule with no vendor prefix, or a secret that does not start with it, is a generic shape and still drops a placeholder", () => {
  const generic = { kind: "anchored", prefix: null, minEntropy: 0, minLength: 0 };
  for (const value of SHAPES) assert.equal(passesFilters(generic, value), false, `generic ${value}`);
  assert.equal(passesFilters(generic, "https://deploy:SEEDpassw0rdSEED@example.test/x"), false);
  assert.equal(passesFilters({ ...generic, prefix: "ghp_" }, "token=ghp_fakefakefake"), false);
  assert.equal(passesFilters({ ...generic, prefix: "ghp_" }, "ghp_a1B2c3D4e5F6g7H8"), true);
});

test("a real ghp_ token whose body spells a placeholder word is a hit in both profiles and is masked", async (t) => {
  const masker = v0Masker(t);
  for (const word of ["fake", "FaKe", "dummy", "Sample", "example", "REPLACE", "insert"]) {
    const token = `ghp_${body(36 - word.length)}${word}`;
    const text = `token: ${token}\n`;
    assert.equal((await masker.scan(text, { profile: "block" })).hits.some((hit) => hit.rule === "betterleaks/github-pat"), true, word);
    assert.equal(await masker.mask(text), "token: ghp_****...(40)\n", word);
    await assert.rejects(masker.assertSendable(text), /possible secret/, word);
  }
});

test("a PEM block whose body holds a placeholder word is a hit over the whole body", async (t) => {
  const engine = engineOf(t, CORE_RULES);
  for (const word of PLANTED) {
    for (const at of PLACES) {
      const key = wrapped(keyWith(word, at));
      const text = `lead\n${pem(key)}\ntrail\n`;
      for (const profile of ["block", "mask"]) {
        const found = (await engine.scan(text, { profile })).hits.filter((hit) => hit.rule.id === "calmer/pem");
        assert.equal(found.length, 1, `${word} at ${at} in ${profile}`);
        assert.equal(text.slice(found[0].secretStart, found[0].secretEnd).includes(key), true, `${word} at ${at} in ${profile}`);
      }
    }
  }
});

test("a PEM marker with no END line is a hit to the end of the text although the text holds a placeholder word", async (t) => {
  const engine = engineOf(t, CORE_RULES);
  for (const word of ["fake", "example", "Sample"]) {
    const text = `-----BEGIN RSA PRIVATE KEY-----\n${wrapped(keyWith(word, 330))}`;
    const found = (await engine.scan(text)).hits.filter((hit) => hit.rule.id === "calmer/pem");
    assert.equal(found.length, 1, word);
    assert.equal(found[0].secretEnd, text.length, word);
  }
});

test("a JWT whose segments hold a placeholder word is a hit in the BLOCK profile", async (t) => {
  const engine = engineOf(t, CORE_RULES);
  for (const word of ["fake", "FaKe", "dummy", "Sample", "REPLACE"]) {
    const token = jwtWith(word);
    const found = (await engine.scan(`header ${token} end`, { profile: "block" })).hits.filter((hit) => hit.rule.id === "calmer/jwt");
    assert.equal(found.length, 1, word);
    assert.equal(found[0].secretEnd - found[0].secretStart, token.length, word);
  }
});

test("the masker leaves no line of a PEM body in clear when the body holds a placeholder word", async (t) => {
  const masker = v0Masker(t);
  for (const word of PLANTED) {
    for (const at of PLACES) {
      const key = wrapped(keyWith(word, at));
      const masked = await masker.mask(`lead\n${pem(key)}\ntrail\n`);
      for (const line of key.split("\n")) assert.equal(masked.includes(line.slice(0, 24)), false, `${word} at ${at}`);
      assert.equal(masked.startsWith("lead\n-----BEGIN RSA PRIVATE KEY-----"), true, `${word} at ${at}`);
      assert.equal(masked.endsWith("trail\n"), true, `${word} at ${at}`);
    }
  }
});
