import assert from "node:assert/strict";
import { test } from "node:test";
import { createExactLayer } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/exact.mjs";

const SECRET = "Zk3Rm7Qp2Xv9Lb4Ns8Td1Wc6Hy0Jf5Ae";
const layerOf = (...values) => createExactLayer({ values });
const found = (layer, text) => layer.scan(text);

const wrap = (text, width, separator = "\n") => text.match(new RegExp(`.{1,${width}}`, "g")).join(separator);
const document = (lead, trail = "") => `${lead}${SECRET}${trail}`;
const encode = (text) => Buffer.from(text).toString("base64");

test("a secret that straddles a line break of wrapped base64 is found by joining the lines", () => {
  const layer = layerOf(SECRET);
  for (const width of [64, 76]) {
    for (const lead of [60, 61, 62, 63, 70, 75, 76]) {
      const text = wrap(encode(document("A".repeat(lead), "B".repeat(90))), width);
      const hits = found(layer, `before\n\n${text}\n\nafter`);
      assert.ok(hits.length > 0, `${width}/${lead}`);
    }
  }
});

test("a hit in joined lines covers the whole run and its line breaks", () => {
  const layer = layerOf(SECRET);
  const block = wrap(encode(document("x".repeat(70), "y".repeat(70))), 76);
  const text = `head\n\n${block}\n\ntail`;
  const [hit] = found(layer, text).filter((item) => text.slice(item.start, item.end).includes("\n"));
  assert.equal(text.slice(hit.start, hit.end), block);
});

test("a short last line of a wrapped block is part of the run", () => {
  const layer = layerOf(SECRET);
  const block = wrap(encode(document("", "")), 40);
  assert.ok(block.split("\n").at(-1).length < 24);
  const hits = found(layer, `${block}\n\nend`);
  assert.ok(hits.length > 0);
});

test("a short line that follows a short line is not part of the run", () => {
  const layer = layerOf(SECRET);
  const text = `${encode(SECRET)}\nend of the file\nfinal`;
  const spans = found(layer, text).map((hit) => text.slice(hit.start, hit.end));
  assert.ok(spans.every((span) => !span.includes("final") && !span.includes("end of")));
});

test("windows line endings between the lines of a wrapped block are joined", () => {
  const layer = layerOf(SECRET);
  const text = wrap(encode(document("p".repeat(100), "q".repeat(100))), 76, "\r\n");
  assert.ok(found(layer, text).length > 0);
});

test("base64 inside base64 is found two levels deep and not three", () => {
  const layer = layerOf(SECRET);
  const one = encode(document("db-password: "));
  assert.ok(found(layer, one).length > 0);
  const two = encode(`key: ${one}\n`);
  assert.ok(found(layer, wrap(two, 76)).length > 0, "level 2");
  const three = encode(`key: ${two}\n`);
  assert.deepEqual(found(layer, wrap(three, 76)), [], "level 3 is a stated limit");
});

test("a secret inside a base64 run at every alignment of the run's own start is found", () => {
  const layer = layerOf(SECRET);
  for (let lead = 0; lead < 12; lead += 1) {
    const text = wrap(encode(document("L".repeat(lead), "T".repeat(40))), 48);
    assert.ok(found(layer, text).length > 0, `lead ${lead}`);
  }
});

test("a run that starts in the middle of a word is decoded at each offset of four", () => {
  const layer = layerOf(SECRET);
  for (const glue of ["a", "ab", "abc", "abcd"]) {
    const encoded = wrap(encode(document("m".repeat(80), "n".repeat(80))), 76);
    assert.ok(found(layer, `${glue}${encoded}`).length > 0, glue);
  }
});

test("a base64 run shorter than 24 characters is not decoded but its direct forms still are", () => {
  const layer = layerOf(SECRET);
  const short = "QWxwaGFCZXRh";
  assert.deepEqual(found(layer, short), []);
  assert.ok(found(layer, encode(SECRET)).length > 0);
});

test("UTF-16 text with a byte-order mark is searched, in both byte orders", () => {
  const layer = layerOf(SECRET);
  const little = `\u00ff\u00fe${[...SECRET].map((char) => `${char}\u0000`).join("")}`;
  const big = `\u00fe\u00ff${[...SECRET].map((char) => `\u0000${char}`).join("")}`;
  for (const text of [little, big]) {
    const hits = found(layer, `out: ${text} end`);
    assert.ok(hits.length > 0);
  }
});

test("UTF-16 text that holds another value is left alone", () => {
  const layer = layerOf(SECRET);
  const other = `\u00ff\u00fe${[..."some other utf16 content here"].map((char) => `${char}\u0000`).join("")}`;
  assert.deepEqual(found(layer, other), []);
});

test("an exact value that is not in the text is not found in decoded text either", () => {
  const layer = layerOf(SECRET);
  const text = wrap(encode("nothing secret in this document ".repeat(20)), 76);
  assert.deepEqual(found(layer, text), []);
});

test("random base64 text of several megabytes is scanned without a hit in bounded time", () => {
  const layer = layerOf(SECRET);
  const lines = [];
  let seed = 12345;
  const next = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed;
  };
  for (let line = 0; line < 60_000; line += 1) lines.push(Buffer.from(Array.from({ length: 57 }, () => next() & 0xff)).toString("base64"));
  const text = lines.join("\n");
  const started = Date.now();
  assert.deepEqual(found(layer, text), []);
  assert.ok(Date.now() - started < 15_000);
});

test("a huge text with many short base64-looking words is scanned in bounded time", () => {
  const layer = layerOf(SECRET);
  const text = "AbCdEfGhIjKlMnOpQrStUvWxYz ".repeat(300_000);
  const started = Date.now();
  assert.deepEqual(found(layer, text), []);
  assert.ok(Date.now() - started < 15_000);
});

test("many registered values still scan a large text in bounded time", () => {
  const values = Array.from({ length: 300 }, (_, index) => `value-${index}-${"Qx7".repeat(8)}`);
  const layer = layerOf(...values);
  const text = "lorem ipsum dolor sit amet, consectetur ".repeat(50_000);
  const started = Date.now();
  assert.deepEqual(found(layer, text), []);
  assert.ok(Date.now() - started < 15_000);
  assert.ok(found(layer, `${text}${values[299]}`).length > 0);
});
