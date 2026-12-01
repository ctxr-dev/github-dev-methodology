import { githubCommand, shellCommandsOfCode } from "./commands.js";

export const READ_TOOLS = Object.freeze(["read", "grep", "glob"]);

export const isReadTool = (name) => READ_TOOLS.includes(name);

const stringOrNull = (value) => (typeof value === "string" ? value : null);

export function stageOneText(event) {
  const input = event?.input;
  if (event?.toolName === "bash") return stringOrNull(input?.command);
  if (event?.toolName === "eval") return stringOrNull(input?.code);
  if (event?.toolName === "github") return githubCommand(input);
  return null;
}

function commandTextOf(event) {
  if (event.toolName === "eval") return shellCommandsOfCode(event.input?.code).join("\n");
  if (event.toolName === "github") return githubCommand(event.input) ?? "";
  return null;
}

export function sessionIdOf(ctx) {
  try {
    return stringOrNull(ctx?.sessionManager?.getSessionId?.());
  } catch {
    return null;
  }
}

function basePayload(event, ctx) {
  if (typeof event?.toolName !== "string" || event.toolName === "") throw new TypeError("calmer: a tool event without a tool name");
  return {
    session_id: sessionIdOf(ctx),
    cwd: ctx?.cwd,
    tool_name: event.toolName,
    tool_input: event.input ?? {},
    tool_use_id: event.toolCallId,
    has_ui: ctx?.hasUI === true,
  };
}

export function payloadOf(event, ctx) {
  const payload = basePayload(event, ctx);
  const commandText = commandTextOf(event);
  return commandText === null ? payload : { ...payload, command_text: commandText };
}

export function resultPayloadOf(event, ctx) {
  return { ...basePayload(event, ctx), tool_response: { content: event.content, details: event.details, isError: event.isError === true } };
}
