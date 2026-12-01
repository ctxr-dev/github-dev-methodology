import { addTokens, buildTranscript, makeCall, NO_TOKENS, textOf } from "./transcript.mjs";

const WRITE_TOOLS = new Set(["edit", "write", "ast_edit", "notebook"]);
const READ_TOOLS = new Set(["read", "grep", "find", "glob", "ls", "ast_grep", "search"]);

function toolOf(name) {
  if (name === "bash") return "shell";
  if (WRITE_TOOLS.has(name)) return "write";
  if (READ_TOOLS.has(name)) return "read";
  return name === "ask" ? "ask" : "other";
}

const pathsOf = (args) => [args?.path, args?.file_path, args?.filePath].filter((path) => typeof path === "string");

function resultOf(event) {
  const exitCode = event.result?.details?.exitCode;
  return { text: textOf(event.result?.content), isError: event.isError === true, exitCode: Number.isInteger(exitCode) ? exitCode : null, declined: false };
}

function assistantTokens(message) {
  const usage = message.usage ?? {};
  return { input: usage.input, output: usage.output, cacheRead: usage.cacheRead, cacheWrite: usage.cacheWrite, costUsd: usage.cost?.total };
}

export function normalizeOmp(events) {
  const starts = new Map();
  const ends = new Map();
  const order = [];
  const assistants = [];
  for (const event of events) {
    if (event.type === "tool_execution_start") {
      starts.set(event.toolCallId, event);
      order.push(event.toolCallId);
    }
    if (event.type === "tool_execution_end") ends.set(event.toolCallId, event);
    if (event.type === "message_end" && event.message?.role === "assistant") assistants.push(event.message);
  }
  const calls = order.map((id) => {
    const start = starts.get(id);
    const args = start.args ?? {};
    const end = ends.get(id);
    return makeCall({
      id, tool: toolOf(start.toolName), name: start.toolName, command: start.toolName === "bash" && typeof args.command === "string" ? args.command : null,
      paths: pathsOf(args), input: args, result: end === undefined ? null : resultOf(end),
    });
  });
  const tokens = assistants.reduce((total, message) => addTokens(total, assistantTokens(message)), NO_TOKENS);
  const textsOf = (message) => textOf(message.content.filter((block) => block?.type === "text"));
  const messages = assistants.map(textsOf).filter((text) => text !== "");
  const reply = assistants.length === 0 ? "" : textsOf(assistants.at(-1));
  return buildTranscript({ client: "omp", model: assistants[0]?.model ?? null, calls, reply, messages, tokens, turns: events.filter((event) => event.type === "turn_end").length });
}
