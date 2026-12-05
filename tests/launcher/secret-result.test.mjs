import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { lateResult, maskResult } from "../../plugins/calmer/skills/calmer/scripts/clients/secret-hooks.mjs";
import { CHUNK_CHARS } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { hookEnv } from "./lib/secret-env.mjs";

const MASKED = "ghp_****...(41)";
const claudePayload = (response, tool = "Bash") => ({ tool_name: tool, tool_response: response });
const clean = (value) => !JSON.stringify(value).includes(SEED) && !JSON.stringify(value).includes("SEEDED");

function pem(bytes) {
  const body = randomBytes(bytes).toString("base64").replaceAll(/(.{64})/g, "$1\n");
  return { key: `-----BEGIN RSA PRIVATE KEY-----\n${body}\n-----END RSA PRIVATE KEY-----\n`, line: body.split("\n")[1] };
}

test("a Claude result with a token is replaced, with its structure kept", async () => {
  const { ports } = hookEnv();
  const response = { stdout: `token ${SEED} done`, stderr: "", interrupted: false, isImage: false };
  const out = await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload(response), ports });
  assert.equal(out.changed, true);
  assert.ok(clean(out.value));
  assert.deepEqual(Object.keys(out.value), Object.keys(response));
  assert.equal(out.value.stdout, `token ${MASKED} done`);
});

test("the default masker of the hook masks a seeded token too", async () => {
  const { home } = hookEnv();
  const out = await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload({ stdout: SEED }), ports: { home, env: {}, now: Date.now } });
  assert.equal(out.changed, true);
  assert.ok(clean(out.value));
});

test("a clean result, a string result and a result with no response change nothing", async () => {
  const { ports } = hookEnv();
  assert.deepEqual(await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload({ stdout: "fine" }), ports }), { changed: false });
  assert.deepEqual(await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload("fine"), ports }), { changed: false });
  assert.equal((await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload(`x ${SEED}`), ports })).changed, true);
  assert.deepEqual(await maskResult({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash" }, ports }), { changed: false });
  assert.deepEqual(await maskResult({ client: "omp", event: "PostToolUse", payload: { tool_name: "bash", tool_response: null }, ports }), { changed: false });
});

test("an RSA key across a chunk boundary is masked whole", async () => {
  const { ports } = hookEnv();
  const { key, line } = pem(2350);
  const text = `${"word ".repeat(Math.floor((CHUNK_CHARS - 1500) / 5))}\n${key}tail\n`;
  assert.ok(text.indexOf("-----BEGIN") < CHUNK_CHARS && text.indexOf("-----END") > CHUNK_CHARS);
  const out = await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload({ stdout: text }), ports: { ...ports, deadlineMs: 600_000 } });
  assert.equal(out.changed, true);
  assert.ok(!out.value.stdout.includes(line) && out.value.stdout.endsWith("tail\n"));
});

test("a Claude failed call is not masked and Codex masks no result, so the output reaches the model as it is", async () => {
  const { ports } = hookEnv();
  const payload = claudePayload({ error: `push rejected for https://x:${SEED}@github.com/a/b` });
  assert.deepEqual(await maskResult({ client: "claude", event: "PostToolUseFailure", payload, ports }), { changed: false });
  assert.deepEqual(await maskResult({ client: "codex", event: "PostToolUse", payload, ports }), { changed: false });
  assert.deepEqual(await maskResult({ client: "codex", event: "PostToolUseFailure", payload, ports }), { changed: false });
});

test("an OMP result is replaced in its content and its details, keeps isError and leaves an image part alone", async () => {
  const { ports } = hookEnv();
  const image = { type: "image", data: "AAAA", mimeType: "image/png" };
  const response = { content: [{ type: "text", text: `out ${SEED}` }, image], details: { trace: { script: `echo ${SEED}` }, exitCode: 0 }, isError: false };
  const out = await maskResult({ client: "omp", event: "PostToolUse", payload: { tool_name: "bash", tool_response: response }, ports });
  assert.equal(out.changed, true);
  assert.ok(clean(out.value));
  assert.equal(out.value.content[0].text, `out ${MASKED}`);
  assert.deepEqual(out.value.content[1], image);
  assert.equal(out.value.details.exitCode, 0);
  assert.equal(out.value.isError, false);
  assert.deepEqual(Object.keys(out.value), ["content", "details", "isError"]);
});

test("a failed OMP call whose error echoes a token is masked and keeps isError true", async () => {
  const { ports } = hookEnv();
  const response = { content: [{ type: "text", text: `remote: rejected https://u:${SEED}@github.com/a/b.git` }], details: { exitCode: 1 }, isError: true };
  const out = await maskResult({ client: "omp", event: "PostToolUse", payload: { tool_name: "bash", tool_response: response }, ports });
  assert.equal(out.changed, true);
  assert.ok(clean(out.value));
  assert.equal(out.value.isError, true);
});

test("an OMP result with no details and no token is unchanged", async () => {
  const { ports } = hookEnv();
  const response = { content: [{ type: "text", text: "ok" }], isError: false };
  assert.deepEqual(await maskResult({ client: "omp", event: "PostToolUse", payload: { tool_name: "read", tool_response: response }, ports }), { changed: false });
});

test("a deadline that ends the pass cuts the text and never answers with the secret", async () => {
  const { ports } = hookEnv();
  const text = `${"word ".repeat(CHUNK_CHARS)} ${SEED}`;
  const out = await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload({ stdout: text }), ports: { ...ports, deadlineMs: -1 } });
  assert.equal(out.changed, true);
  assert.ok(clean(out.value));
  assert.ok(out.value.stdout.length < text.length);
  const roomy = await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload({ stdout: text }), ports });
  assert.ok(roomy.value.stdout.length > out.value.stdout.length && clean(roomy.value));
});

test("a late result for a PostToolUse call cuts every string leaf instead of leaking the value (R1-02)", () => {
  const response = { stdout: `token ${SEED} done`, stderr: "", interrupted: false, isImage: false };
  const payload = { tool_name: "Bash", tool_response: response };
  const claude = lateResult({ client: "claude", event: "PostToolUse", payload });
  assert.equal(claude.changed, true);
  assert.ok(!claude.value.stdout.includes(SEED));
  assert.equal(claude.value.stderr, "");
  assert.equal(claude.value.interrupted, false);
  const ompResponse = { content: [{ type: "text", text: `err ${SEED}` }], details: null, isError: true };
  const omp = lateResult({ client: "omp", event: "PostToolUseFailure", payload: { tool_name: "bash", tool_response: ompResponse } });
  assert.equal(omp.changed, true);
  assert.ok(!JSON.stringify(omp.value).includes(SEED));
  assert.equal(omp.value.isError, true);
  assert.deepEqual(lateResult({ client: "codex", event: "PostToolUse", payload }), { changed: false });
  assert.deepEqual(lateResult({ client: "claude", event: "PostToolUseFailure", payload }), { changed: false });
  assert.deepEqual(lateResult({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash" } }), { changed: false });
});
