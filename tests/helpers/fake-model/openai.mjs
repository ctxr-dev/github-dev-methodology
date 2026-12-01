import { toolCallsOf } from "./turns.mjs";

const USAGE = { input_tokens: 1, output_tokens: 1, total_tokens: 2 };
const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function messageItem(text, serial) {
  return { type: "message", id: `msg_fake_${serial}`, role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] };
}

function callItem(call, serial, position) {
  return { type: "function_call", id: `fc_fake_${serial}_${position}`, call_id: `call_fake_${serial}${position === 0 ? "" : `_${position}`}`, name: call.name, arguments: JSON.stringify(call.input), status: "completed" };
}

export function openaiResponse(turn, { model, serial }) {
  const output = [];
  if (turn.text !== undefined) output.push(messageItem(turn.text, serial));
  toolCallsOf(turn).forEach((call, position) => output.push(callItem(call, serial, position)));
  return { id: `resp_fake_${serial}`, object: "response", status: "completed", model, output, usage: USAGE };
}

function itemEvents(item, index) {
  const open = { ...item, status: "in_progress", content: item.type === "message" ? [] : undefined, arguments: item.type === "function_call" ? "" : undefined };
  const added = sse("response.output_item.added", { type: "response.output_item.added", output_index: index, item: open });
  const done = sse("response.output_item.done", { type: "response.output_item.done", output_index: index, item });
  if (item.type === "message") {
    const text = item.content[0].text;
    return [added, sse("response.output_text.delta", { type: "response.output_text.delta", item_id: item.id, output_index: index, content_index: 0, delta: text }), sse("response.output_text.done", { type: "response.output_text.done", item_id: item.id, output_index: index, content_index: 0, text }), done];
  }
  return [added, sse("response.function_call_arguments.delta", { type: "response.function_call_arguments.delta", item_id: item.id, output_index: index, delta: item.arguments }), sse("response.function_call_arguments.done", { type: "response.function_call_arguments.done", item_id: item.id, output_index: index, arguments: item.arguments }), done];
}

export function openaiSse(response) {
  const started = { ...response, status: "in_progress", output: [] };
  const parts = [sse("response.created", { type: "response.created", response: started })];
  response.output.forEach((item, index) => parts.push(...itemEvents(item, index)));
  parts.push(sse("response.completed", { type: "response.completed", response }));
  return parts.join("");
}

export const openaiError = (message) => ({ error: { type: "invalid_request_error", message, param: null, code: null } });
