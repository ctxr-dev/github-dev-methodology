import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASS_BOUNDS, STARS, createMasker, genericToken, isMaskToken, lengthClass } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { MIN_RULES } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { ALPHABET, DATA_DIR, EMPTY_ENV, body, githubToken, syntheticMasker, v0Masker } from "./core/maskers.mjs";
import { baseRule } from "./core/helpers.mjs";
import { mergedRegions, replacementsOf, shippedExamples } from "./core/replacements.mjs";

const VENDOR_SHAPE = /^[A-Za-z0-9_-]{1,8}\*{4}\.\.\.\(\d+\)$/;

test("a 40-character GitHub token is masked to its vendor prefix and its exact length", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  assert.equal(token.length, 40);
  assert.equal(await masker.mask(`token ${token} end`), "token ghp_****...(40) end");
  assert.match("ghp_****...(40)", VENDOR_SHAPE);
});

test("a fixed-length token shows its exact length and a variable one shows none", async (t) => {
  const masker = v0Masker(t);
  assert.equal(await masker.mask(`k=sk_live_${body(24)}`), "k=sk_live_****...(32)");
  assert.equal(await masker.mask(`k=glpat-${body(27)}`), "k=glpat-****...");
  assert.equal(await masker.mask(`k=pypi-AgEIcHlwaS5vcmc${body(70)}`), "k=pypi-****...");
});

test("a generic match shows no prefix and a length class of about 16, 32, 64 or 128", async (t) => {
  const masker = v0Masker(t);
  for (const [length, size] of [[12, 16], [23, 16], [24, 32], [47, 32], [48, 64], [95, 64], [96, 128], [400, 128]]) {
    const text = `API_TOKEN=${body(length, 3)}`;
    const masked = await masker.mask(text);
    assert.equal(masked, `API_TOKEN=${STARS}(${size})`, String(length));
    assert.equal(lengthClass(length), size);
  }
  assert.deepEqual(CLASS_BOUNDS.map(([, size]) => size), [16, 32, 64]);
});

test("a URL masks only its password and keeps the user and the host", async (t) => {
  const masker = v0Masker(t);
  const text = "git clone https://deploy:SEEDpassw0rdSEED@example.test/org/repo.git";
  assert.equal(await masker.mask(text), "git clone https://deploy:****...(16)@example.test/org/repo.git");
});

test("a PEM block keeps its header and footer lines and masks the body whole, even above the window", async (t) => {
  const masker = v0Masker(t);
  const lines = Array.from({ length: 110 }, (_, index) => body(64, index));
  const pem = `-----BEGIN RSA PRIVATE KEY-----\n${lines.join("\n")}\n-----END RSA PRIVATE KEY-----`;
  assert.ok(pem.length > 6500);
  const masked = await masker.mask(`before\n${pem}\nafter`);
  assert.equal(masked, "before\n-----BEGIN RSA PRIVATE KEY-----\n****...(128)\n-----END RSA PRIVATE KEY-----\nafter");
});

test("a lone PEM marker is masked to the end of the text", async (t) => {
  const masker = v0Masker(t);
  const text = `log start\n-----BEGIN PRIVATE KEY-----\n${body(900)}\n${body(900, 5)}\nmore text`;
  const masked = await masker.mask(text);
  assert.equal(masked, "log start\n-----BEGIN PRIVATE KEY-----\n****...(128)");
});

test("a PEM block that is cut by the 16 KB window leaves no body line unmasked inside the window", async (t) => {
  const masker = v0Masker(t);
  const text = `-----BEGIN PRIVATE KEY-----\n${body(20000)}`;
  const masked = await masker.mask(text);
  assert.ok(masked.startsWith("-----BEGIN PRIVATE KEY-----\n****...(128)"));
  assert.ok(masked.length < 20000 - 4000, "everything inside the window is gone");
});

test("a value that its rule marks with a refine group is masked without the characters that the rule uses as its boundary", async (t) => {
  const refined = baseRule({ id: "t/refined", regex: "(^|[^a-z0-9])(?<refine>tkn_[a-z0-9]{12})([^a-z0-9]|$)" });
  const { masker } = syntheticMasker(t, [refined], { manifest: false });
  assert.equal(await masker.mask("use tkn_abcdefghijkl now and more"), "use tkn_****...(16) now and more");
  assert.equal(await masker.mask("x=tkn_abcdefghijkl;"), "x=tkn_****...(16);");
  assert.equal(await masker.mask("tkn_abcdefghijkl\nnext line"), "tkn_****...(16)\nnext line");
});

test("masking is idempotent for every kind of mask", async (t) => {
  const masker = v0Masker(t);
  const text = [
    `a ${githubToken()} b`,
    `API_TOKEN=${body(40)}`,
    "https://deploy:SEEDpassw0rdSEED@example.test/x",
    `k=glpat-${body(27)}`,
    `-----BEGIN PRIVATE KEY-----\n${body(80)}\n-----END PRIVATE KEY-----`,
  ].join("\n");
  const once = await masker.mask(text);
  assert.notEqual(once, text);
  assert.equal(await masker.mask(once), once);
});

test("a text with nothing to mask comes back byte for byte, with any line ending and any script", async (t) => {
  const masker = v0Masker(t);
  for (const text of ["", "plain text\r\nwith CRLF\r\n", "naïve café 日本語 😀\n", `${"line of text\n".repeat(1000)}`, "ghp_ is a prefix and nothing else", "token = ", "password: short"]) {
    assert.equal(await masker.mask(text), text);
  }
});

test("tokens at the start, at the end, adjacent and repeated are all masked", async (t) => {
  const masker = v0Masker(t);
  const one = githubToken();
  const two = githubToken(9);
  assert.equal(await masker.mask(one), "ghp_****...(40)");
  assert.equal(await masker.mask(`x ${one}`), "x ghp_****...(40)");
  assert.equal(await masker.mask(`${one}\n${two}`), "ghp_****...(40)\nghp_****...(40)");
  assert.equal(await masker.mask(`${one},${two};${one}`), "ghp_****...(40),ghp_****...(40);ghp_****...(40)");
});

test("a token with a look-alike prefix, a wrong length or a letter case change is not a token", async (t) => {
  const masker = v0Masker(t);
  for (const text of [`gһp_${body(36)}`, `ghp_${body(35)}`, `GHP_${body(36)}`, `ghp-${body(36)}`]) {
    assert.equal(await masker.mask(text), text, text);
  }
});

test("a token glued to a letter in front is still masked, the letter and the run behind it are handled as stated", async (t) => {
  const masker = v0Masker(t);
  assert.equal(await masker.mask(`xghp_${body(36)}`), "xghp_****...(40)");
  assert.equal(await masker.mask(`ghp_${body(36)}_more`), "ghp_****...(45)");
});

test("a mask token is recognised in each of its shapes and nothing else is", () => {
  for (const token of ["ghp_****...(40)", "sk_live_****...(32)", "glpat-****...", "eyJ****...", "****...(32)", "  ****...(128)\n"]) assert.equal(isMaskToken(token), true, token);
  for (const text of ["", "****...", "ghp_abcdef", "ghp_****...(40", "ghp_****..(40)", "ninechars****...(4)", "****...(x)", "a ghp_****...(40)", "ghp_****...(40) b"]) assert.equal(isMaskToken(text), false, text);
  assert.equal(genericToken(5), "****...(16)");
});

test("every registered prefix has at most 8 characters", async () => {
  const { readFileSync } = await import("node:fs");
  const { DATA_DIR } = await import("./core/maskers.mjs");
  const registry = JSON.parse(readFileSync(`${DATA_DIR}/prefixes.json`, "utf8"));
  for (const prefix of Object.keys(registry.prefixes)) assert.ok(prefix.length >= 1 && prefix.length <= 8, prefix);
});

test("a very large text is masked and every secret in it is gone", async (t) => {
  const masker = v0Masker(t);
  const filler = "the quick brown fox jumps over the lazy dog 0123456789\n".repeat(60_000);
  const text = `${githubToken()}\n${filler}${githubToken(11)}\n${filler}${githubToken(22)}`;
  assert.ok(text.length > 6_000_000);
  const masked = await masker.mask(text);
  assert.equal(masked.includes("ghp_SEED"), false);
  assert.equal(masked.split("ghp_****...(40)").length, 4);
  assert.equal(masked.length, text.length - 3 * 40 + 3 * "ghp_****...(40)".length);
  assert.ok(ALPHABET.length > 0);
});

test("every replacement the shipped rules make for a shipped example is a mask token, for at least 90% of the examples", async (t) => {
  const masker = createMasker({ dataDir: DATA_DIR, env: EMPTY_ENV, minRules: MIN_RULES, requireManifest: true });
  t.after(() => masker.close());
  const examples = shippedExamples();
  let checked = 0;
  for (const { id, text } of examples) {
    const { hits } = await masker.scan(text, { profile: "mask" });
    const replacements = hits.length === 0 ? null : replacementsOf(text, mergedRegions(hits), await masker.mask(text));
    for (const replacement of replacements ?? []) {
      assert.equal(isMaskToken(replacement), true, `${id}: ${JSON.stringify(replacement)}`);
      checked += 1;
    }
  }
  assert.ok(checked >= examples.length * 0.9, `${checked} replacements checked for ${examples.length} examples`);
});
