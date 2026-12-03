import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { CHUNK_CHARS, maskToolResult } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { DATA_DIR } from "./helpers.mjs";

const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const FILLER_LINE = "lorem ipsum dolor sit amet consectetur adipiscing\n";
const PROBE = 32;
const STRIDE = 97;

const filler = (length) => FILLER_LINE.repeat(Math.ceil(length / FILLER_LINE.length)).slice(0, length);
const base64 = (length) => randomBytes(length).toString("base64").replaceAll("=", "").slice(0, length);

function wideToken(bodyLength) {
  const open = "LS0tLS1CRUdJTiB" + "UFJJVkFURSBLRVkt";
  const close = "LS0t";
  const first = base64(bodyLength);
  const second = base64(bodyLength);
  return { text: `${open}${first}${close}${second}`, parts: [first, second] };
}

function pemBlock(bodyLength) {
  const lines = base64(bodyLength).match(/.{1,64}/g);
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

const BOUNDARY_SHIFTS = [0, 1, 4000, 9000, 14000];

for (const bodyLength of [7000, 3500]) {
  test(`a ${bodyLength * 2 + 35}-character wide-window token across a chunk boundary leaves nothing in clear`, async () => {
    const token = wideToken(bodyLength);
    for (const shift of BOUNDARY_SHIFTS) {
      const before = CHUNK_CHARS - shift;
      assert.deepEqual(await leaked(token, before), [], `token starts ${shift} characters before the boundary`);
    }
  });
}

test("a base64 PEM key across a chunk boundary leaves nothing in clear when it is the widest-window rule", async () => {
  const token = wideToken(7900);
  const text = `${filler(CHUNK_CHARS - 9000)}${token.text}`;
  const { value } = await maskToolResult({ tool: "Bash", response: { stdout: text }, masker });
  assert.deepEqual(probesOf(token.parts).filter((probe) => value.stdout.includes(probe)), []);
});

test("a PEM block across a chunk boundary leaves nothing in clear", async () => {
  const block = pemBlock(12000);
  for (const shift of [100, 3000, 8000, 11000, 15000]) {
    assert.deepEqual(await leaked(block, CHUNK_CHARS - shift), [], `block starts ${shift} characters before the boundary`);
  }
});
