import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { scripted } from "./turns.mjs";
import { startFakeModel } from "./server.mjs";
import { writeRecords } from "./recorder.mjs";

const AGENT_BODY = { model: "stub-model", max_tokens: 64, stream: false, tools: [{ name: "Bash", input_schema: { type: "object" } }], messages: [{ role: "user", content: "go" }] };

async function withServer(t, script) {
  const fake = await startFakeModel({ script });
  t.after(() => fake.close());
  return fake;
}

const post = (fake, path, body, headers = {}) => fetch(`${fake.url}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

function sseEvents(text) {
  return text.split("\n\n").filter(Boolean).map((block) => {
    const lines = block.split("\n");
    return { event: lines[0].replace(/^event: /, ""), data: JSON.parse(lines[1].replace(/^data: /, "")) };
  });
}

test("an Anthropic request gets the scripted tool call as a tool_use block and stop_reason tool_use", async (t) => {
  const fake = await withServer(t, scripted([{ text: "running it", tool: { name: "Bash", input: { command: "echo ran-bash" } } }]));
  const reply = await (await post(fake, "/v1/messages", AGENT_BODY, { "x-api-key": "dummy" })).json();
  assert.equal(reply.type, "message");
  assert.equal(reply.role, "assistant");
  assert.equal(reply.model, "stub-model");
  assert.equal(reply.stop_reason, "tool_use");
  assert.deepEqual(reply.content[0], { type: "text", text: "running it" });
  assert.equal(reply.content[1].type, "tool_use");
  assert.match(reply.content[1].id, /^toolu_fake_\d+$/);
  assert.deepEqual([reply.content[1].name, reply.content[1].input], ["Bash", { command: "echo ran-bash" }]);
});

test("an Anthropic stream carries the same turn as events in the order the SDK expects", async (t) => {
  const fake = await withServer(t, scripted([{ text: "hi", tools: [{ name: "Bash", input: { command: "a" } }, { name: "Bash", input: { command: "b" } }] }]));
  const response = await post(fake, "/v1/messages?beta=true", { ...AGENT_BODY, stream: true });
  assert.match(response.headers.get("content-type"), /^text\/event-stream/);
  const events = sseEvents(await response.text());
  assert.deepEqual(events.map((entry) => entry.event), ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "content_block_start", "content_block_delta", "content_block_stop", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"]);
  assert.deepEqual(events[2].data.delta, { type: "text_delta", text: "hi" });
  assert.equal(events[4].data.content_block.type, "tool_use");
  assert.deepEqual(events[4].data.content_block.input, {});
  assert.deepEqual(JSON.parse(events[5].data.delta.partial_json), { command: "a" });
  assert.deepEqual(JSON.parse(events[8].data.delta.partial_json), { command: "b" });
  assert.equal(events[10].data.delta.stop_reason, "tool_use");
  assert.equal(events[0].data.message.model, "stub-model");
});

test("an OpenAI responses request gets the scripted call as a function_call item, in a stream and in a plain reply", async (t) => {
  const fake = await withServer(t, scripted([{ tool: { name: "shell", input: { command: ["bash", "-lc", "echo ran-bash"] } } }, { text: "all done" }]));
  const body = { model: "stub-model", stream: true, tools: [{ type: "function", name: "shell" }], input: [{ type: "message", role: "user", content: [{ type: "input_text", text: "go" }] }] };
  const events = sseEvents(await (await post(fake, "/v1/responses", body)).text());
  assert.deepEqual(events.map((entry) => entry.event), ["response.created", "response.output_item.added", "response.function_call_arguments.delta", "response.function_call_arguments.done", "response.output_item.done", "response.completed"]);
  const done = events.find((entry) => entry.event === "response.output_item.done").data.item;
  assert.equal(done.type, "function_call");
  assert.equal(done.name, "shell");
  assert.match(done.call_id, /^call_fake_\d+$/);
  assert.deepEqual(JSON.parse(done.arguments), { command: ["bash", "-lc", "echo ran-bash"] });
  assert.equal(events.at(-1).data.response.status, "completed");
  assert.equal(events.at(-1).data.response.output[0].call_id, done.call_id);
  const plain = await (await post(fake, "/v1/responses", { ...body, stream: false })).json();
  assert.equal(plain.object, "response");
  assert.deepEqual(plain.output[0].content, [{ type: "output_text", text: "all done", annotations: [] }]);
});

test("only a request that offers tools is a turn of the script, and any other request is answered with ok", async (t) => {
  const fake = await withServer(t, scripted([{ text: "first" }, { text: "second" }]));
  const side = await (await post(fake, "/v1/messages", { model: "small", max_tokens: 1, messages: [{ role: "user", content: "quota" }] })).json();
  assert.deepEqual(side.content, [{ type: "text", text: "ok" }]);
  const first = await (await post(fake, "/v1/messages", AGENT_BODY)).json();
  const second = await (await post(fake, "/v1/messages", AGENT_BODY)).json();
  const after = await (await post(fake, "/v1/messages", AGENT_BODY)).json();
  assert.deepEqual([first.content[0].text, second.content[0].text, after.content[0].text], ["first", "second", "done"]);
});

test("a turn can be a function of the request: it sees the tools on offer and the tool results of the last message on both APIs", async (t) => {
  const seen = [];
  const fake = await withServer(t, (context) => {
    seen.push(context);
    return { text: "seen" };
  });
  const result = { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: [{ type: "text", text: "ran-bash" }] }, { type: "tool_result", tool_use_id: "toolu_2", content: "plain", is_error: true }] };
  await post(fake, "/v1/messages", { ...AGENT_BODY, messages: [{ role: "user", content: "go" }, { role: "assistant", content: [{ type: "text", text: "x" }] }, result] });
  await post(fake, "/v1/responses", { model: "m", stream: false, tools: [{ type: "function", name: "shell" }, { type: "function", function: { name: "other" } }], input: [{ type: "message", role: "user", content: "go" }, { type: "function_call", call_id: "call_1", name: "shell", arguments: "{}" }, { type: "function_call_output", call_id: "call_1", output: "ran-bash" }] });
  assert.deepEqual(seen.map((context) => [context.api, context.index, context.toolNames]), [["anthropic", 0, ["Bash"]], ["openai", 1, ["shell", "other"]]]);
  assert.deepEqual(seen[0].toolResults, [{ id: "toolu_1", text: "ran-bash", isError: false }, { id: "toolu_2", text: "plain", isError: true }]);
  assert.deepEqual(seen[1].toolResults, [{ id: "call_1", text: "ran-bash", isError: false }]);
});

test("every request is recorded, the key headers are hidden, and a body can be searched", async (t) => {
  const fake = await withServer(t, scripted([]));
  await post(fake, "/v1/messages", { ...AGENT_BODY, messages: [{ role: "user", content: "SEED-token-body" }] }, { "x-api-key": "dummy-key-value", authorization: "Bearer dummy-bearer" });
  await post(fake, "/v1/nothing", { any: "thing" });
  await post(fake, "/v1/messages", "{not json");
  assert.deepEqual(fake.requests.map((entry) => [entry.method, entry.path, entry.status]), [["POST", "/v1/messages", 200], ["POST", "/v1/nothing", 404], ["POST", "/v1/messages", 400]]);
  assert.deepEqual(fake.requests[0].body.messages, [{ role: "user", content: "SEED-token-body" }]);
  assert.equal(fake.requests[2].body, null);
  assert.equal(fake.requests[2].bodyText, "{not json");
  assert.equal(fake.requests[0].headers["x-api-key"], "<hidden>");
  assert.equal(fake.requests[0].headers.authorization, "<hidden>");
  assert.equal(JSON.stringify(fake.requests).includes("dummy-key-value"), false);
  assert.equal(fake.requestsContaining("SEED-token-body").length, 1);
  assert.deepEqual(fake.requestsContaining("never sent"), []);
  assert.equal(fake.agentTurns, 1);
});

test("a wrong body, a wrong route and the model list are answered as the clients expect", async (t) => {
  const fake = await withServer(t, scripted([]));
  const bad = await post(fake, "/v1/messages", "{not json");
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.type, "invalid_request_error");
  const missing = await post(fake, "/v1/other", {});
  assert.equal(missing.status, 404);
  const models = await (await fetch(`${fake.url}/v1/models`)).json();
  assert.ok(models.data.some((entry) => entry.id === "stub-model") && Array.isArray(models.models));
});

test("the records are written one file per request in the order they came and nothing else is written", async (t) => {
  const fake = await withServer(t, scripted([]));
  await post(fake, "/v1/messages", AGENT_BODY);
  await post(fake, "/v1/responses", { model: "m", stream: false, tools: [{ name: "shell" }], input: [] });
  const dir = mkdtempSync(join(tmpdir(), "fake-model-records-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeRecords(dir, fake.requests);
  assert.deepEqual(readdirSync(dir), ["001-post-v1-messages.json", "002-post-v1-responses.json"]);
  assert.equal(JSON.parse(readFileSync(join(dir, "001-post-v1-messages.json"), "utf8")).body.model, "stub-model");
});

test("a closed server refuses connections and closing it twice is harmless", async () => {
  const fake = await startFakeModel({ script: scripted([]) });
  await fake.close();
  await assert.rejects(() => fetch(`${fake.url}/v1/models`));
  await fake.close();
});
