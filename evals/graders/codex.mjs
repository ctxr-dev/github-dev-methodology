import { addTokens, buildTranscript, makeCall, NO_TOKENS, unwrapShell } from "./transcript.mjs";

const FILE_KINDS = new Set(["add", "update", "delete"]);

function shellResult(item) {
  if (item.status === "in_progress") return null;
  const exitCode = Number.isInteger(item.exit_code) ? item.exit_code : null;
  const declined = item.status === "declined";
  return { text: item.aggregated_output ?? "", isError: declined || item.status === "failed" || (exitCode !== null && exitCode !== 0), exitCode, declined };
}

function callOf(item) {
  if (item.type === "command_execution") {
    const command = unwrapShell(item.command ?? "");
    return makeCall({ id: item.id, tool: "shell", name: "command_execution", command, input: { command: item.command }, result: shellResult(item) });
  }
  if (item.type === "file_change") {
    const paths = (item.changes ?? []).filter((change) => FILE_KINDS.has(change.kind) || typeof change.path === "string").map((change) => change.path);
    const result = item.status === "in_progress" ? null : { text: "", isError: item.status === "failed", exitCode: null, declined: item.status === "declined" };
    return makeCall({ id: item.id, tool: "write", name: "file_change", paths, input: { changes: item.changes ?? [] }, result });
  }
  if (item.type === "mcp_tool_call") return makeCall({ id: item.id, tool: "other", name: `${item.server}.${item.tool}`, input: item.arguments ?? {}, result: null });
  return null;
}

export function normalizeCodex(events) {
  const calls = new Map();
  const messages = [];
  let tokens = NO_TOKENS;
  let turns = 0;
  for (const event of events) {
    const item = event.item;
    if ((event.type === "item.started" || event.type === "item.completed") && item !== undefined) {
      const call = callOf(item);
      if (call !== null) calls.set(item.id, call);
      if (event.type === "item.completed" && item.type === "agent_message") messages.push(item.text ?? "");
    }
    if (event.type === "turn.completed") {
      turns += 1;
      const usage = event.usage ?? {};
      tokens = addTokens(tokens, { input: usage.input_tokens, output: usage.output_tokens, cacheRead: usage.cached_input_tokens });
    }
  }
  return buildTranscript({ client: "codex", model: null, calls: [...calls.values()], reply: messages.at(-1) ?? "", messages, tokens, turns });
}
