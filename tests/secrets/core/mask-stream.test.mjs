import assert from "node:assert/strict";
import { test } from "node:test";
import { HOLD, PEM_HOLD } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { LONG_WINDOW } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { body, githubToken, syntheticMasker, tokenRule, v0Masker } from "./maskers.mjs";

async function viaChunks(masker, chunks) {
  const stream = masker.createStream();
  const parts = [];
  for (const chunk of chunks) parts.push(await masker.mask(chunk, { stream }));
  parts.push(await masker.mask("", { stream, final: true }));
  return parts;
}

const cutAt = (text, size) => Array.from({ length: Math.ceil(text.length / size) }, (_, index) => text.slice(index * size, (index + 1) * size));

test("a token split at every offset of two chunks is masked as it is in one piece", async (t) => {
  const masker = v0Masker(t);
  const text = `value: ${githubToken()} and API_TOKEN=${body(40)} end`;
  const whole = await masker.mask(text);
  for (let at = 1; at < text.length; at += 1) {
    const parts = await viaChunks(masker, [text.slice(0, at), text.slice(at)]);
    assert.equal(parts.join(""), whole, `split at ${at}`);
    assert.equal(parts.join("").includes("ghp_SEED"), false);
  }
});

test("a long stream in small chunks never emits a raw secret, wherever the secret falls", async (t) => {
  const masker = v0Masker(t);
  const filler = "lorem ipsum dolor sit amet consectetur\n".repeat(400);
  for (const shift of [0, 1, 7, 13, 29, 37, 38, 39]) {
    const text = `${filler.slice(shift)}${githubToken()}\n${filler}${githubToken(5)}`;
    const parts = await viaChunks(masker, cutAt(text, 1000));
    assert.equal(parts.join(""), await masker.mask(text), `shift ${shift}`);
    for (const part of parts) assert.equal(part.includes("ghp_SEED"), false);
  }
});

test("text before the hold zone is emitted while the stream is open and the rest only at the end", async (t) => {
  const { masker } = syntheticMasker(t, [tokenRule()], { manifest: false });
  const stream = masker.createStream();
  const size = LONG_WINDOW.after + HOLD;
  const first = await masker.mask("a".repeat(size), { stream });
  assert.equal(first.length, HOLD);
  const last = await masker.mask("tail", { stream, final: true });
  assert.equal(first.length + last.length, size + 4);
  assert.equal(stream.tail, "");
});

test("a PEM block that straddles many chunks is held back until it is closed and then masked whole", async (t) => {
  const masker = v0Masker(t);
  const lines = Array.from({ length: 120 }, (_, index) => body(64, index));
  const pem = `-----BEGIN RSA PRIVATE KEY-----\n${lines.join("\n")}\n-----END RSA PRIVATE KEY-----\n`;
  const text = `${"x".repeat(5000)}\n${pem}${"y".repeat(5000)}`;
  const parts = await viaChunks(masker, cutAt(text, 700));
  const joined = parts.join("");
  assert.equal(joined, await masker.mask(text));
  assert.equal(joined.includes(lines[0]), false);
  assert.ok(PEM_HOLD > 16384);
});

test("a lone PEM header at the end of a stream is held and masked when the stream ends", async (t) => {
  const masker = v0Masker(t);
  const text = `${"z".repeat(6000)}\n-----BEGIN PRIVATE KEY-----\n${body(2000)}`;
  const parts = await viaChunks(masker, cutAt(text, 500));
  assert.equal(parts.join(""), await masker.mask(text));
  assert.equal(parts.join("").includes(body(40)), false);
});

test("a stream that is never finished holds its tail without emitting it", async (t) => {
  const masker = v0Masker(t);
  const stream = masker.createStream();
  const out = await masker.mask(`short ${githubToken()}`, { stream });
  assert.equal(out, "");
  assert.ok(stream.tail.includes("ghp_"));
});
