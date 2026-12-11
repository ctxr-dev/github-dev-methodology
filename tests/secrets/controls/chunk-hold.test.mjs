import assert from "node:assert/strict";
import { test } from "node:test";
import { isPlaceholder } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/engine.mjs";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { CHUNK_CHARS, maskToolResult } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { DATA_DIR } from "./helpers.mjs";

const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const FILLER_LINE = "lorem ipsum dolor sit amet consectetur adipiscing\n";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const COLUMNS = 64;
const PROBE = 32;
const STRIDE = 97;
const WIDE_SHIFTS = [0, 1, 4000, 9000, 14000];
const BLOCK_SHIFTS = [100, 3000, 8000, 11000, 15000];
const PLANTED_WORDS = ["fake", "FaKe", "ExAmPlE", "REDACTED", "changeme"];

const filler = (length) => FILLER_LINE.repeat(Math.ceil(length / FILLER_LINE.length)).slice(0, length);

function base64(length, seed) {
  let state = seed >>> 0;
  let text = "";
  while (text.length < length) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    text += ALPHABET[state >>> 26];
  }
  assert.equal(isPlaceholder(text), false, `seed ${seed} makes a body that holds a placeholder word`);
  return text;
}

function wideToken(bodyLength, seed) {
  const open = "LS0tLS1CRUdJTiB" + "UFJJVkFURSBLRVkt";
  const close = "LS0t";
  const first = base64(bodyLength, seed);
  const second = base64(bodyLength, seed + 1);
  return { text: `${open}${first}${close}${second}`, parts: [first, second] };
}

function pemBlock(bodyLength, seed, word = "") {
  const plain = base64(bodyLength, seed);
  const at = Math.floor(bodyLength / 2);
  const body = `${plain.slice(0, at)}${word}${plain.slice(at + word.length)}`;
  const lines = body.match(new RegExp(`.{1,${COLUMNS}}`, "g"));
  const text = `-----BEGIN RSA PRIVATE KEY-----\n${lines.join("\n")}\n-----END RSA PRIVATE KEY-----\n`;
  return { text, parts: [lines.join("\n")] };
}

function probesOf(parts) {
  const probes = [];
  for (const part of parts) for (let at = 0; at + PROBE <= part.length; at += STRIDE) probes.push(part.slice(at, at + PROBE));
  return probes;
}

async function leaked(token, before) {
  const text = `${filler(before)}${token.text}\n${filler(2000)}`;
  const { value } = await maskToolResult({ tool: "Bash", response: { stdout: text }, masker });
  return probesOf(token.parts).filter((probe) => value.stdout.includes(probe));
}

for (const bodyLength of [7000, 3500]) {
  test(`a ${bodyLength * 2 + 35}-character wide-window token across a chunk boundary leaves nothing in clear`, async () => {
    const token = wideToken(bodyLength, 1000 + bodyLength);
    for (const shift of WIDE_SHIFTS) {
      const before = CHUNK_CHARS - shift;
      assert.deepEqual(await leaked(token, before), [], `token starts ${shift} characters before the boundary`);
    }
  });
}

test("a base64 PEM key across a chunk boundary leaves nothing in clear when it is the widest-window rule", async () => {
  const token = wideToken(7900, 7900);
  const text = `${filler(CHUNK_CHARS - 9000)}${token.text}`;
  const { value } = await maskToolResult({ tool: "Bash", response: { stdout: text }, masker });
  assert.deepEqual(probesOf(token.parts).filter((probe) => value.stdout.includes(probe)), []);
});

test("a PEM block across a chunk boundary leaves nothing in clear", async () => {
  const block = pemBlock(12000, 12000);
  for (const shift of BLOCK_SHIFTS) {
    assert.deepEqual(await leaked(block, CHUNK_CHARS - shift), [], `block starts ${shift} characters before the boundary`);
  }
});

for (const word of PLANTED_WORDS) {
  test(`a PEM block whose body holds ${word} across a chunk boundary leaves nothing in clear`, async () => {
    const block = pemBlock(12000, 12001, word);
    assert.equal(block.text.includes(word), true);
    for (const shift of BLOCK_SHIFTS) {
      assert.deepEqual(await leaked(block, CHUNK_CHARS - shift), [], `block with ${word} starts ${shift} characters before the boundary`);
    }
  });
}
