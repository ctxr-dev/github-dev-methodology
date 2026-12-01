import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf } from "./lib/decide-kit.mjs";
import { CLIENTS, outboundOf } from "./lib/send-kit.mjs";

const decide = createDecider([lock]);
const READ_NAMES = ["mcp__github__get_file_contents", "mcp__github__list_pull_requests", "mcp__x__frobnicate", "search_code", "a tool with spaces"];
const WRITE_NAMES = ["mcp__github__create_pull_request", "mcp__github__merge_pull_request", "mcp__github__push_files", "mcp__github__Create_Or_Update_File"];
const FIELDS = { title: "x", body: "hello", nested: { deep: "y", list: ["a", "b"] }, count: 3 };

async function mcp(name, { client = CLIENTS[0], verdict, fields = FIELDS, scanned = true } = {}) {
  const outbound = outboundOf(verdict);
  const context = contextOf({ client: client.client, cap: client.cap, ...(scanned ? { outbound } : {}) });
  return { result: await decide({ tool: "mcp", name, fields }, context), requests: outbound.requests };
}

test("every MCP tool is one send-class call whatever its name, with all its fields in scope, tier 1 on a read name and tiers 1 and 2 on a write name", async () => {
  for (const name of READ_NAMES) {
    const { result, requests } = await mcp(name);
    assert.deepEqual(requests, [{ class: "mcp", id: "mcp", name, fields: FIELDS, tiers: [1] }], name);
    assert.deepEqual(result, { decision: "allow", reason: "", rule: null, findings: [] }, name);
  }
  for (const name of WRITE_NAMES) {
    const { requests } = await mcp(name);
    assert.deepEqual(requests, [{ class: "mcp", id: "mcp", name, fields: FIELDS, tiers: [1, 2] }], name);
  }
});

test("a write tool asks on Claude and on OMP with a screen, and is a deny with the terminal instruction on Codex and without a screen", async () => {
  const [claude, codex, ompScreen, ompNoScreen] = CLIENTS;
  for (const name of WRITE_NAMES) {
    for (const client of [claude, ompScreen]) {
      const { result } = await mcp(name, { client });
      assert.deepEqual([result.decision, result.rule], ["ask", "ask-mcp-write"], `${client.name} ${name}`);
    }
    for (const client of [codex, ompNoScreen]) {
      const { result } = await mcp(name, { client });
      assert.deepEqual([result.decision, result.rule], ["deny", "ask-mcp-write"], `${client.name} ${name}`);
      assert.ok(result.reason.includes("Run the same command yourself in a terminal"), client.name);
    }
  }
});

test("the scan result of an MCP call is mapped like any other send, and a failed scan is a deny", async () => {
  const [claude, codex] = CLIENTS;
  for (const name of [READ_NAMES[0], WRITE_NAMES[0]]) {
    const anchored = (await mcp(name, { verdict: { kind: "anchored" } })).result;
    assert.deepEqual([anchored.decision, anchored.rule], ["deny", "send-secret"], name);
    const contextual = (await mcp(name, { verdict: { kind: "contextual" }, client: claude })).result;
    assert.equal(contextual.decision, "ask", name);
    assert.ok(contextual.findings.some((entry) => entry.rule === "send-contextual"), name);
    const denied = (await mcp(name, { verdict: { kind: "contextual" }, client: codex })).result;
    assert.equal(denied.decision, "deny", name);
    assert.ok(denied.findings.some((entry) => entry.rule === "send-contextual" && entry.decision === "deny"), name);
    for (const verdict of [{ kind: "error" }, () => { throw new Error("broke"); }, () => undefined]) {
      const failed = (await mcp(name, { verdict })).result;
      assert.deepEqual([failed.decision, failed.rule], ["deny", "send-cannot-check"], name);
    }
    assert.equal((await mcp(name, { verdict: { kind: "too-large" } })).result.rule, "send-too-large", name);
  }
});

test("a context with no scan function still asks for a write tool and passes a read tool, and never reads a field", async () => {
  assert.equal((await mcp(READ_NAMES[0], { scanned: false })).result.decision, "allow");
  assert.equal((await mcp(WRITE_NAMES[0], { scanned: false })).result.rule, "ask-mcp-write");
});

test("an MCP call with no fields and a call with a name that is not a string are still judged, and never crash", async () => {
  const { requests } = await mcp("mcp__x__ping", { fields: null });
  assert.deepEqual(requests, [{ class: "mcp", id: "mcp", name: "mcp__x__ping", fields: {}, tiers: [1] }]);
  const outbound = outboundOf();
  const result = await decide({ tool: "mcp", fields: FIELDS }, contextOf({ outbound }));
  assert.equal(result.decision, "allow");
  assert.equal(outbound.requests[0].name, "");
});

test("a client's own network tool is beyond the classification and is never scanned", async () => {
  const outbound = outboundOf();
  for (const call of [{ tool: "WebFetch", url: "https://example.com", prompt: "x" }, { tool: "WebSearch", query: "x" }, { tool: "web_search", query: "x" }]) {
    assert.deepEqual(await decide(call, contextOf({ outbound })), { decision: "allow", reason: "", rule: null, findings: [] });
  }
  assert.deepEqual(outbound.requests, []);
});
