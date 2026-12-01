import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { createMasker } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { CHUNK_CHARS, DEADLINE_MS, maskOmpResult, maskToolResult } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { DATA_DIR } from "./controls/helpers.mjs";
import { SEED } from "../seams/lib/masker.mjs";

const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });

function pem(kind, bytes) {
  const body = randomBytes(bytes).toString("base64").replaceAll(/(.{64})/g, "$1\n");
  return `-----BEGIN ${kind}-----\n${body}\n-----END ${kind}-----\n`;
}

const mask = (response, extra = {}) => maskToolResult({ tool: "Bash", response, masker, ...extra });

test("a seeded token in any string is masked while keys, other values and array lengths stay", async () => {
  const response = { stdout: `token ${SEED} done`, stderr: "", interrupted: false, isImage: false, lines: ["a", SEED, "c"] };
  const { value } = await mask(response);
  assert.ok(!JSON.stringify(value).includes(SEED));
  assert.deepEqual(Object.keys(value), Object.keys(response));
  assert.equal(value.lines.length, 3);
  assert.equal(value.lines[0], "a");
  assert.equal(value.interrupted, false);
  assert.equal(value.stderr, "");
});

test("a key that is itself the token is masked", async () => {
  const { value } = await mask({ [SEED]: "plain value" });
  assert.ok(!JSON.stringify(value).includes(SEED));
  assert.equal(Object.keys(value).length, 1);
});

test("images and binaries are left untouched", async () => {
  const image = { type: "image", source: { type: "base64", data: SEED } };
  const { value } = await mask([image, { type: "text", text: SEED }]);
  assert.deepEqual(value[0], image);
  assert.ok(!value[1].text.includes(SEED));
});

test("an unknown shape is masked everywhere and recorded by masked key names only", async () => {
  const records = [];
  const response = { [`new-${SEED}`]: SEED, nested: { deeper: [SEED] } };
  const { value, unknownShape } = await mask(response, { onUnknown: async (record) => records.push(record) });
  assert.equal(unknownShape, true);
  assert.ok(!JSON.stringify(value).includes(SEED));
  assert.equal(records.length, 1);
  assert.equal(records[0].tool, "Bash");
  assert.ok(!JSON.stringify(records).includes(SEED));
  assert.ok(records[0].keys.includes("deeper"));
});

test("a known shape records nothing", async () => {
  const records = [];
  await mask({ stdout: "x", stderr: "", interrupted: false }, { onUnknown: async (record) => records.push(record) });
  assert.deepEqual(records, []);
});

for (const [name, kind, bytes] of [["RSA-4096", "RSA PRIVATE KEY", 2350], ["RSA-8192", "RSA PRIVATE KEY", 4700]]) {
  test(`a ${name} key across a chunk boundary is masked whole`, async () => {
    const key = pem(kind, bytes);
    const text = `${"word ".repeat(Math.floor((CHUNK_CHARS - 1500) / 5))}\n${key}tail text\n`;
    assert.ok(text.indexOf("-----BEGIN") < CHUNK_CHARS && text.indexOf("-----END") > CHUNK_CHARS);
    const { value, cut } = await mask({ stdout: text }, { deadlineMs: 600_000 });
    assert.equal(cut, false);
    const secretLine = key.split("\n")[2];
    assert.ok(!value.stdout.includes(secretLine));
    assert.ok(value.stdout.endsWith("tail text\n"));
  });
}

test("a deadline that has run out cuts the rest with the notice and shows no key part", async () => {
  const key = pem("RSA PRIVATE KEY", 7500);
  const text = `${"word ".repeat(Math.floor(CHUNK_CHARS / 5))}\n${"more ".repeat(1000)}\n${key}`;
  let calls = 0;
  const now = () => (calls++ < 2 ? 0 : 10_000);
  const { value, cut } = await mask({ stdout: text }, { now, startedAt: 0, deadlineMs: 3000 });
  assert.equal(cut, true);
  assert.match(value.stdout, /MB were not checked for secrets and were not shown; run it again with the output filtered, for example `\| tail -200`$/);
  assert.ok(!value.stdout.includes(key.split("\n")[3]));
});

test("a deadline that counts from the start of the process replaces every leaf once it has passed", async () => {
  const { value, cut } = await mask({ stdout: "visible text", stderr: "more" }, { startedAt: 0, now: () => DEADLINE_MS + 1 });
  assert.equal(cut, true);
  assert.match(value.stdout, /MB were not checked/);
  assert.match(value.stderr, /MB were not checked/);
});

test("a 10 MB result as Claude delivers an MCP result is answered within twice the deadline", async () => {
  const big = "lorem ipsum dolor sit amet ".repeat(Math.ceil((10 * 1024 * 1024) / 27));
  const started = Date.now();
  const { value, cut } = await mask([{ type: "text", text: big }]);
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 2 * DEADLINE_MS, `took ${elapsed} ms`);
  assert.ok(cut || value[0].text.length > 10 * 1024 * 1024 - 100);
  assert.equal(value.length, 1);
});

test("an OMP failed call is masked in content, details and isError", async () => {
  const event = { toolName: "bash", toolCallId: "c1", isError: true, content: [{ type: "text", text: `exit 1 ${SEED}` }], details: { exitCode: 1, trace: { script: `echo ${SEED}` }, other: SEED } };
  const answer = await maskOmpResult({ event, masker });
  assert.ok(!JSON.stringify(answer).includes(SEED));
  assert.equal(answer.isError, true);
  assert.equal(answer.details.exitCode, 1);
  assert.equal(answer.content.length, 1);
});
