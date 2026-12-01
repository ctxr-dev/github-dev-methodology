import { toolCallsOf } from "./turns.mjs";

const USAGE = { input_tokens: 1, output_tokens: 1 };
const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

export function anthropicMessage(turn, { model, serial }) {
  const calls = toolCallsOf(turn);
  const content = [];
  if (turn.text !== undefined) content.push({ type: "text", text: turn.text });
  calls.forEach((call, position) => content.push({ type: "tool_use", id: `toolu_fake_${serial}${position === 0 ? "" : `_${position}`}`, name: call.name, input: call.input }));
  return { id: `msg_fake_${serial}`, type: "message", role: "assistant", model, content, stop_reason: calls.length > 0 ? "tool_use" : "end_turn", stop_sequence: null, usage: USAGE };
}

function blockEvents(block, index) {
  if (block.type === "text") {
    return [sse("content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }), sse("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } })];
  }
  return [sse("content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: block.id, name: block.name, input: {} } }), sse("content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } })];
}

export function anthropicSse(message) {
  const start = { ...message, content: [], stop_reason: null };
  const parts = [sse("message_start", { type: "message_start", message: start })];
  message.content.forEach((block, index) => parts.push(...blockEvents(block, index), sse("content_block_stop", { type: "content_block_stop", index })));
  parts.push(sse("message_delta", { type: "message_delta", delta: { stop_reason: message.stop_reason, stop_sequence: null }, usage: { output_tokens: 1 } }), sse("message_stop", { type: "message_stop" }));
  return parts.join("");
}

export const anthropicError = (message) => ({ type: "error", error: { type: "invalid_request_error", message } });
