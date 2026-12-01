import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_VALUE_LENGTH, WRAP_WIDTHS, createExactLayer, expandValue, qualifiesByName, valuesFromEnv, variantsOf } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/exact.mjs";

export const SECRET = "Zk3Rm7Qp2Xv9Lb4Ns8Td1Wc6Hy0Jf5Ae";

const layerOf = (...values) => createExactLayer({ values });
const spans = (layer, text) => layer.scan(text).map((hit) => text.slice(hit.start, hit.end));

test("a variable name qualifies by one of the eight words, as a word or inside a long word", () => {
  for (const name of ["API_TOKEN", "GITHUB_TOKEN", "AWS_SECRET_ACCESS_KEY", "DB_PASSWORD", "DB_PASS", "OAUTH", "SSH_AUTH_SOCK", "CREDENTIALS", "PRIVATE_KEY", "apiKey", "APIKEY", "MY_SECRETS", "ADMIN_PASSWD"]) {
    assert.equal(qualifiesByName(name), true, name);
  }
});

test("a variable name that only contains a short word inside another word does not qualify", () => {
  for (const name of ["PATH", "HOME", "GIT_AUTHOR_NAME", "KEYBOARD", "PASSENGER", "AUTHORITY", "EDITOR", "TERM_PROGRAM", "LANG"]) {
    assert.equal(qualifiesByName(name), false, name);
  }
});

test("values come from qualifying names and from the password inside a URL in any variable", () => {
  const found = valuesFromEnv({
    API_TOKEN: "tokenvalue-1",
    PATH: "/usr/bin:/bin",
    DATABASE_URL: "postgres://app:s3cr%40tpassw0rd@db.example.test:5432/app",
    EMPTY_SECRET: "",
    NOT_TEXT: undefined,
  });
  assert.deepEqual(found.sort(), ["s3cr%40tpassw0rd", "s3cr@tpassw0rd", "tokenvalue-1"].sort());
});

test("a value of seven characters is skipped and one of eight is kept", () => {
  assert.deepEqual(expandValue("abcdefg"), []);
  assert.deepEqual(expandValue("abcdefgh"), ["abcdefgh"]);
  assert.equal(layerOf("abcdefg").size(), 0);
  assert.equal(layerOf("abcdefgh").size(), 1);
});

test("a multi-line value is registered whole and line by line, without armor lines and short lines", () => {
  const value = "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\nshort\nKjzD1u9rQ0w2T9yRm7\n-----END PRIVATE KEY-----";
  const expanded = expandValue(value);
  assert.ok(expanded.includes(value));
  assert.ok(expanded.includes("MIIEvQIBADANBgkqhkiG9w0BAQEFAASC"));
  assert.ok(expanded.includes("KjzD1u9rQ0w2T9yRm7"));
  assert.equal(expanded.some((part) => part === "short" || part.startsWith("-----BEGIN") && part !== value), false);
});

test("a value longer than the cap is registered only by its lines", () => {
  const line = "A1b2C3d4E5f6G7h8";
  const long = Array.from({ length: Math.ceil(MAX_VALUE_LENGTH / 10) }, () => line).join("\n");
  const expanded = expandValue(long);
  assert.equal(expanded.includes(long), false);
  assert.deepEqual(expanded, [line]);
});

test("a raw value is found at any place of a text, repeatedly", () => {
  const layer = layerOf(SECRET);
  assert.deepEqual(spans(layer, `a ${SECRET} b ${SECRET}`), [SECRET, SECRET]);
  assert.deepEqual(spans(layer, `${SECRET}${SECRET}`), [SECRET, SECRET]);
});

test("the comparison is ordinal: another case or another Unicode form is another value", () => {
  assert.deepEqual(spans(layerOf(SECRET), SECRET.toLowerCase()), []);
  const composed = "caf\u00e9-secret-value";
  assert.deepEqual(spans(layerOf(composed), "caf\u0065\u0301-secret-value"), []);
  assert.deepEqual(spans(layerOf(composed), composed), [composed]);
});

test("base64 is found at every alignment, with and without padding, at the start and the end", () => {
  const layer = layerOf(SECRET);
  for (const lead of ["", "a", "ab", "abc", "abcd"]) {
    for (const trail of ["", "x", "xy", "xyz"]) {
      const encoded = Buffer.from(`${lead}${SECRET}${trail}`).toString("base64");
      assert.ok(spans(layer, `v=${encoded}!`).length > 0, `${lead}|${trail}`);
    }
  }
});

test("base64 in the URL-safe alphabet is found at every alignment", () => {
  const layer = layerOf(`${SECRET}?>>~~`);
  for (const lead of ["", "a", "ab"]) {
    const encoded = Buffer.from(`${lead}${SECRET}?>>~~`).toString("base64url");
    assert.ok(spans(layer, encoded).length > 0, lead);
  }
});

test("hex is found in both cases", () => {
  const layer = layerOf(SECRET);
  const hex = Buffer.from(SECRET).toString("hex");
  assert.deepEqual(spans(layer, `x ${hex} y`), [hex]);
  assert.deepEqual(spans(layer, hex.toUpperCase()), [hex.toUpperCase()]);
});

test("a URL-encoded value is found in every common encoder's form", () => {
  const value = "p@ss word/with+odd:chars!'()*~é";
  const layer = layerOf(value);
  for (const form of [encodeURIComponent(value), encodeURIComponent(value).replaceAll("%20", "+"), encodeURIComponent(value).replaceAll(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)]) {
    assert.deepEqual(spans(layer, `q=${form}&x=1`), [form], form);
  }
  const lower = encodeURIComponent(value).toLowerCase();
  assert.equal(spans(layer, lower).length, 0, "lower-casing the whole encoding changes the letters of the value too");
});

test("a JSON-escaped value is found, with quotes, backslashes, newlines, slashes and non-ASCII text", () => {
  const value = 'q"uo\\te/line\nbreak-é-😀-secret';
  const layer = layerOf(value);
  const body = JSON.stringify(value).slice(1, -1);
  assert.ok(spans(layer, `{"k":"${body}"}`).includes(body));
  const ascii = body.replaceAll(/[^\x20-\x7e]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
  assert.ok(spans(layer, `"${ascii}"`).includes(ascii));
  const escapedSlash = body.replaceAll("/", "\\/");
  assert.ok(spans(layer, escapedSlash).includes(escapedSlash));
});

test("a shell-quoted value is found in single-quote, ANSI-C, backslash and double-quote forms", () => {
  const value = "it's a $pecial \"value\" with `ticks`";
  const layer = layerOf(value);
  const single = `'${value.replaceAll("'", "'\\''")}'`;
  const backslashed = value.replaceAll(/[^A-Za-z0-9_@%+=:,./-]/g, "\\$&");
  const doubled = `"${value.replaceAll(/["\\$`]/g, "\\$&")}"`;
  for (const form of [single, backslashed, doubled]) assert.deepEqual(spans(layer, `export V=${form}`), [form], form);
});

test("a base64 value wrapped at 76 and at 64 columns is found with LF and with CRLF", () => {
  const long = `${SECRET}-${SECRET}-${SECRET}`;
  const layer = layerOf(long);
  const padded = Buffer.from(long).toString("base64");
  for (const width of WRAP_WIDTHS) {
    for (const separator of ["\n", "\r\n"]) {
      const lines = padded.match(new RegExp(`.{1,${width}}`, "g"));
      assert.ok(lines.length > 1);
      const form = lines.join(separator);
      assert.ok(spans(layer, `begin\n\n${form}\n\nend`).includes(form), `${width} ${JSON.stringify(separator)}`);
    }
  }
});

test("every form of the variants set is at least eight characters and the set repeats nothing", () => {
  const forms = variantsOf(SECRET);
  assert.ok(forms.length >= 6);
  assert.equal(new Set(forms).size, forms.length);
  assert.ok(forms.every((form) => form.length >= 8));
  assert.equal(forms[0], SECRET);
});

test("the longest form is known so that a rolling tail can be sized", () => {
  const layer = layerOf(SECRET);
  assert.ok(layer.longest() >= SECRET.length * 2);
});

test("a value registered later is found and a value never registered is not", () => {
  const layer = layerOf(SECRET);
  assert.deepEqual(spans(layer, "later-registered-value"), []);
  assert.equal(layer.register("later-registered-value"), 1);
  assert.deepEqual(spans(layer, "x later-registered-value y"), ["later-registered-value"]);
  assert.equal(layer.register("later-registered-value"), 0);
});

test("adjacent and overlapping hits are all reported in order", () => {
  const layer = layerOf(SECRET, `${SECRET.slice(10)}-more-text`);
  const text = `${SECRET}${SECRET.slice(10)}-more-text`;
  const found = layer.scan(text);
  assert.ok(found.length >= 2);
  for (let at = 1; at < found.length; at += 1) assert.ok(found[at].start >= found[at - 1].start);
});

test("a text without a registered value has no hit, and an empty layer scans nothing", () => {
  assert.deepEqual(spans(layerOf(SECRET), "nothing to see here"), []);
  assert.deepEqual(createExactLayer().scan(SECRET), []);
  assert.deepEqual(layerOf(SECRET).scan(""), []);
});
