import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { maskResult } from "../../plugins/calmer/skills/calmer/scripts/clients/secret-hooks.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { hookEnv } from "./lib/secret-env.mjs";

const VALUE_MARK = "plain-value-marker";
const recordFile = (home, client) => join(home, "state", `mask-unknown.${client}`);
const recordOf = (home, client) => (existsSync(recordFile(home, client)) ? JSON.parse(readFileSync(recordFile(home, client), "utf8")) : null);
const claudePayload = (response) => ({ tool_name: "mcp__srv__tool", tool_response: response });

test("F038: a Claude result of an unknown shape is masked and recorded by tool name and key names only", async () => {
  const { ports, home } = hookEnv();
  const response = { deeper: { note: `${VALUE_MARK} ${SEED}` }, [`key_${SEED}`]: VALUE_MARK };
  const out = await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload(response), ports });
  assert.equal(out.changed, true);
  assert.ok(!JSON.stringify(out.value).includes(SEED));
  const file = recordOf(home, "claude");
  assert.notEqual(file, null);
  assert.equal(file.count, 1);
  assert.equal(file.records[0].tool, "mcp__srv__tool");
  assert.ok(JSON.parse(file.records[0].keys).includes("deeper"));
  assert.ok(!JSON.stringify(file).includes(SEED));
  assert.ok(!JSON.stringify(file).includes(VALUE_MARK));
});

test("F038: an OMP result whose details are of an unknown shape is recorded on the OMP file, and a known shape records nothing", async () => {
  const { ports, home } = hookEnv();
  const known = { content: [{ type: "text", text: "fine" }], details: null, isError: false };
  await maskResult({ client: "omp", event: "PostToolUse", payload: { tool_name: "read", tool_response: known }, ports });
  assert.equal(recordOf(home, "omp"), null);
  const unknown = { content: [{ type: "text", text: `token ${SEED}` }], details: { deeper: 1 }, isError: false };
  const out = await maskResult({ client: "omp", event: "PostToolUse", payload: { tool_name: "read", tool_response: unknown }, ports });
  assert.equal(out.changed, true);
  assert.equal(recordOf(home, "omp")?.count, 1);
  assert.equal(recordOf(home, "claude"), null);
});

test("F038: a record that cannot be written does not stop the masking", async () => {
  const { ports, home } = hookEnv();
  rmSync(join(home, "state"), { recursive: true, force: true });
  writeFileSync(join(home, "state"), "not a folder");
  const response = { deeper: `token ${SEED}` };
  const out = await maskResult({ client: "claude", event: "PostToolUse", payload: claudePayload(response), ports }).catch((error) => ({ changed: false, failure: error.message }));
  assert.equal(out.failure, undefined);
  assert.equal(out.changed, true);
  assert.ok(!JSON.stringify(out.value).includes(SEED));
});
