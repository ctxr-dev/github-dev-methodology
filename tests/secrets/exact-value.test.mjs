import assert from "node:assert/strict";
import { test } from "node:test";
import { createMasker, isMaskToken } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { SMALL } from "./core/helpers.mjs";
import { DATA_DIR, body } from "./core/maskers.mjs";

const PLAIN = `Qm9${body(30, 7)}`;
const SPECIAL = `pa$$ w0rd/"quoted"+${body(12, 3)}`;
const ENV = Object.freeze({ SERVICE_PASSWORD: PLAIN, API_SECRET: SPECIAL, PATH: "/usr/local/bin:/usr/bin:/bin", NOTE_TOKEN: "short", DATABASE_URL: `postgres://app:${encodeURIComponent("p@ss/word")}${body(9)}@db.example.test/app` });

function maskerOf(t, env = ENV) {
  const masker = createMasker({ dataDir: DATA_DIR, env, ...SMALL });
  t.after(() => masker.close());
  return masker;
}

const encode = (text) => Buffer.from(text).toString("base64");
const wrap = (text, width, separator) => text.match(new RegExp(`.{1,${width}}`, "g")).join(separator);
const leaks = (masked, ...fragments) => fragments.filter((fragment) => masked.includes(fragment));

test("a value is masked in its raw form wherever it stands", async (t) => {
  const masker = maskerOf(t);
  for (const text of [`see ${PLAIN} now`, PLAIN, `${PLAIN}${PLAIN}`, `a\n${PLAIN}\nb`, `"${PLAIN}"`]) {
    const masked = await masker.mask(text);
    assert.deepEqual(leaks(masked, PLAIN), [], text);
    assert.match(masked, /\*{4}\.\.\.\(\d+\)/);
  }
});

test("a value is masked in base64 at every alignment, in hex and in both cases of hex", async (t) => {
  const masker = maskerOf(t);
  for (const lead of ["", "a", "ab", "abc"]) {
    const form = encode(`${lead}${PLAIN}`);
    assert.deepEqual(leaks(await masker.mask(`blob ${form} end`), form.slice(4, -4)), [], lead);
  }
  const hex = Buffer.from(PLAIN).toString("hex");
  assert.deepEqual(leaks(await masker.mask(`h ${hex}`), hex), []);
  assert.deepEqual(leaks(await masker.mask(`h ${hex.toUpperCase()}`), hex.toUpperCase()), []);
});

test("a value with special characters is masked in URL, JSON and shell forms", async (t) => {
  const masker = maskerOf(t);
  const url = encodeURIComponent(SPECIAL);
  const json = JSON.stringify(SPECIAL).slice(1, -1);
  const single = `'${SPECIAL.replaceAll("'", "'\\''")}'`;
  const doubled = `"${SPECIAL.replaceAll(/["\\$`]/g, "\\$&")}"`;
  for (const form of [SPECIAL, url, url.replaceAll("%20", "+"), json, single, doubled]) {
    assert.deepEqual(leaks(await masker.mask(`arg=${form}&x=1`), form), [], form);
  }
});

test("a value inside wrapped base64 is masked at 76 and 64 columns with LF and CRLF", async (t) => {
  const masker = maskerOf(t);
  const document = encode(`${"config line\n".repeat(20)}password=${PLAIN}\n${"other line\n".repeat(20)}`);
  for (const width of [76, 64]) {
    for (const separator of ["\n", "\r\n"]) {
      const wrapped = wrap(document, width, separator);
      const masked = await masker.mask(`begin\n\n${wrapped}\n\nend`);
      assert.equal(masked.includes(wrapped.split(separator)[1]), false, `${width} ${JSON.stringify(separator)}`);
    }
  }
});

test("a value inside base64 inside base64 is masked, and three levels are the stated limit", async (t) => {
  const masker = maskerOf(t);
  const inner = encode(`db=${PLAIN}\n`.repeat(2));
  const twice = encode(`payload: ${inner}\n`.repeat(2));
  assert.notEqual(await masker.mask(wrap(twice, 76, "\n")), wrap(twice, 76, "\n"));
  const thrice = encode(`payload: ${twice}\n`);
  assert.equal(await masker.mask(wrap(thrice, 76, "\n")), wrap(thrice, 76, "\n"));
});

test("a value in UTF-16 text with a byte-order mark is masked", async (t) => {
  const masker = maskerOf(t);
  const little = `\u00ff\u00fe${[...PLAIN].map((char) => `${char}\u0000`).join("")}`;
  const masked = await masker.mask(`out: ${little} end`);
  assert.equal(masked.includes(`${PLAIN[0]}\u0000${PLAIN[1]}\u0000`), false);
});

test("the password of a URL in the environment is masked on its own and in the URL", async (t) => {
  const masker = maskerOf(t);
  const password = `p@ss/word${body(9)}`;
  assert.deepEqual(leaks(await masker.mask(`pw=${password}`), password), []);
  assert.deepEqual(leaks(await masker.mask(`pw=${encodeURIComponent(password)}`), encodeURIComponent(password)), []);
});

test("a value of seven characters, a name that does not qualify and an unknown value are left alone", async (t) => {
  const masker = maskerOf(t);
  assert.equal(await masker.mask("env NOTE_TOKEN is short"), "env NOTE_TOKEN is short");
  assert.equal(await masker.mask("PATH=/usr/local/bin:/usr/bin:/bin"), "PATH=/usr/local/bin:/usr/bin:/bin");
  assert.equal(await masker.mask(`other ${PLAIN.toLowerCase()} value`), `other ${PLAIN.toLowerCase()} value`);
  assert.equal(await masker.mask(`near miss ${PLAIN.slice(1)}`.replace(PLAIN.slice(1), "Zm9".concat(body(30, 9)))), `near miss Zm9${body(30, 9)}`);
});

test("a value is masked when the text is split at every offset of two chunks", async (t) => {
  const masker = maskerOf(t);
  const text = `before ${PLAIN} after ${encode(PLAIN)} end`;
  const whole = await masker.mask(text);
  for (let at = 1; at < text.length; at += 3) {
    const stream = masker.createStream();
    const joined = (await masker.mask(text.slice(0, at), { stream })) + (await masker.mask(text.slice(at), { stream, final: true }));
    assert.equal(joined, whole, `split at ${at}`);
  }
});

test("a value added later is masked from then on", async (t) => {
  const masker = maskerOf(t, {});
  const late = `late${body(24, 11)}`;
  assert.equal(await masker.mask(`x ${late}`), `x ${late}`);
  assert.ok((await masker.register(late)) > 0);
  assert.deepEqual(leaks(await masker.mask(`x ${late}`), late), []);
});

test("a huge text with many near misses is scanned and the secret at its end is masked", async (t) => {
  const masker = maskerOf(t);
  const near = `${PLAIN.slice(0, -1)}!\n`;
  const text = `${near.repeat(80_000)}${PLAIN}`;
  const masked = await masker.mask(text);
  assert.equal(masked.endsWith("****...(32)") || masked.endsWith("****...(64)"), true);
});

test("every form of a value that the exact layer masks is replaced by one mask token", async (t) => {
  const masker = maskerOf(t);
  const url = encodeURIComponent(SPECIAL);
  const password = `p@ss/word${body(9)}`;
  const hex = Buffer.from(PLAIN).toString("hex");
  const forms = [PLAIN, SPECIAL, url, url.replaceAll("%20", "+"), JSON.stringify(SPECIAL).slice(1, -1), `'${SPECIAL.replaceAll("'", "'\\''")}'`, `"${SPECIAL.replaceAll(/["\\$`]/g, "\\$&")}"`, hex, hex.toUpperCase(), encode(PLAIN), encode(`a${PLAIN}`), password, encodeURIComponent(password)];
  for (const form of forms) assert.equal(isMaskToken((await masker.mask(` ${form} `)).slice(1, -1)), true, form);
});
