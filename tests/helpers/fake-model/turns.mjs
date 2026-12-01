const DEFAULT_TURN = Object.freeze({ text: "done" });
const HIDDEN_HEADERS = new Set(["x-api-key", "authorization", "proxy-authorization"]);

export function scripted(turns) {
  let next = 0;
  return (context) => {
    const entry = turns[next] ?? DEFAULT_TURN;
    next += 1;
    return typeof entry === "function" ? entry(context) : entry;
  };
}

export function toolCallsOf(turn) {
  if (turn.tools !== undefined) return turn.tools;
  return turn.tool === undefined ? [] : [turn.tool];
}

export const isAgentTurn = (body) => Array.isArray(body?.tools) && body.tools.length > 0;

export const hiddenHeaders = (headers) => Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, HIDDEN_HEADERS.has(name) ? "<hidden>" : value]));

const textOf = (content) => (Array.isArray(content) ? content.map((block) => block?.text ?? "").join("") : String(content ?? ""));

function anthropicResults(body) {
  const last = body.messages?.at(-1);
  if (last?.role !== "user" || !Array.isArray(last.content)) return [];
  return last.content.filter((block) => block?.type === "tool_result").map((block) => ({ id: block.tool_use_id, text: textOf(block.content), isError: block.is_error === true }));
}

function openaiResults(body) {
  const items = Array.isArray(body.input) ? body.input : [];
  let start = items.length;
  while (start > 0 && items[start - 1]?.type === "function_call_output") start -= 1;
  return items.slice(start).map((item) => ({ id: item.call_id, text: textOf(item.output), isError: false }));
}

const toolNamesOf = (body) => (body.tools ?? []).map((tool) => tool.name ?? tool.function?.name).filter(Boolean);

export function contextOf({ api, body, index }) {
  const toolResults = api === "anthropic" ? anthropicResults(body) : openaiResults(body);
  return { api, index, model: body.model ?? "stub-model", toolNames: toolNamesOf(body), toolResults, body };
}
