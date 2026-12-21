import { debugCommand, githubCommand, gitlabCommand, shellCommandsOfCode } from "./commands.js";
import { rootSessionOf } from "../skills/calmer/scripts/core/leases/holder.mjs";

export const READ_TOOLS = Object.freeze(["read", "grep", "glob"]);

export const FILE_TOOLS = Object.freeze(["edit", "write"]);
const MCP_PREFIX = "mcp__";

export const isReadTool = (name) => READ_TOOLS.includes(name);

const isUnjudgedByName = (name) => typeof name !== "string" || isReadTool(name) || FILE_TOOLS.includes(name) || name.startsWith(MCP_PREFIX);

const stringOrNull = (value) => (typeof value === "string" ? value : null);

function commandStringsOf(input) {
  const found = [];
  const pending = [input];
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value !== "object" || value === null) continue;
    for (const [key, child] of Object.entries(value)) {
      if (key === "command" && typeof child === "string") found.push(child);
      else pending.push(child);
    }
  }
  return found;
}

const joinedOrNull = (texts) => (texts.length === 0 ? null : texts.join("\n"));

export function stageOneText(event) {
  const input = event?.input;
  if (event?.toolName === "bash") return stringOrNull(input?.command);
  if (event?.toolName === "eval") return stringOrNull(input?.code);
  if (event?.toolName === "github") return githubCommand(input);
  if (event?.toolName === "gitlab") return gitlabCommand(input);
  if (event?.toolName === "debug") return joinedOrNull([debugCommand(input), ...commandStringsOf(input)].filter((text) => text !== null));
  return isUnjudgedByName(event?.toolName) ? null : joinedOrNull(commandStringsOf(input));
}

function commandTextOf(event) {
  if (event.toolName === "eval") return shellCommandsOfCode(event.input?.code).join("\n");
  if (event.toolName === "github") return githubCommand(event.input) ?? "";
  if (event.toolName === "gitlab") return gitlabCommand(event.input) ?? "";
  if (event.toolName === "debug") return debugCommand(event.input) ?? "";
  return null;
}

export function sessionIdOf(ctx) {
  try {
    return stringOrNull(ctx?.sessionManager?.getSessionId?.());
  } catch {
    return null;
  }
}

function agentFieldsOf(env) {
  const root = rootSessionOf(env?.PI_SESSION_FILE);
  return root === null ? {} : { agent_kind: "sub", parent_session_id: root };
}

function basePayload(event, ctx, env) {
  if (typeof event?.toolName !== "string" || event.toolName === "") throw new TypeError("calmer: a tool event without a tool name");
  return {
    session_id: sessionIdOf(ctx),
    cwd: ctx?.cwd,
    tool_name: event.toolName,
    tool_input: event.input ?? {},
    tool_use_id: event.toolCallId,
    has_ui: ctx?.hasUI === true,
    ...agentFieldsOf(env),
  };
}

export function payloadOf(event, ctx, env = {}) {
  const payload = basePayload(event, ctx, env);
  const commandText = commandTextOf(event);
  return commandText === null ? payload : { ...payload, command_text: commandText };
}

export function resultPayloadOf(event, ctx, env = {}) {
  return { ...basePayload(event, ctx, env), tool_response: { content: event.content, details: event.details, isError: event.isError === true } };
}
