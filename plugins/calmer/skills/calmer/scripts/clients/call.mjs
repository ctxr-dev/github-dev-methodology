import { UNREADABLE_PATH, headerPaths, pathSpellings } from "./edit-forms.mjs";
const PATCH_PATH = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm;
const MOVE_PATH = /^\*\*\* Move to: (.+)$/gm;
const SECTION_PATH = /^\[(.+)#[0-9A-F]{4}\]\s*$/gm;
const SECTION_MOVE = /^MV[ \t]+(.+?)[ \t]*$/gm;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value !== "";
const FILE_STAND_IN = "edit";
const PATH_FIELDS = ["file_path", "notebook_path", "path", "file", "rename"];
const unquote = (text) => (text.length > 1 && "\"'".includes(text[0]) && text.endsWith(text[0]) ? text.slice(1, -1) : text);

function listOf(value) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.every(isText) ? value : [UNREADABLE_PATH];
  if (typeof value !== "string") return [UNREADABLE_PATH];
  if (value === "") return [];
  if (!"[{".includes(value.trimStart()[0])) return [value];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every(isText) ? parsed : [UNREADABLE_PATH];
  } catch {
    return [value];
  }
}

const editEntryPaths = (edits) => (Array.isArray(edits) ? edits.filter(isObject).flatMap((entry) => PATH_FIELDS.map((field) => entry[field]).filter(isText)) : []);

function directPaths(input) {
  const moved = input.action === "rename_file" && isText(input.new_name) ? [input.new_name] : [];
  return [...PATH_FIELDS.map((field) => input[field]).filter(isText), ...listOf(input.paths), ...editEntryPaths(input.edits), ...moved];
}

function patchTextPaths(patch) {
  const named = [...patch.matchAll(PATCH_PATH), ...patch.matchAll(MOVE_PATH), ...patch.matchAll(SECTION_PATH)].map((found) => found[1].trim());
  return [...named, ...[...patch.matchAll(SECTION_MOVE)].map((found) => unquote(found[1])), ...headerPaths(patch)];
}

const patchPaths = (input) => [input.command, input.input].filter((patch) => typeof patch === "string").flatMap(patchTextPaths);

function kindOf(adapter, tool, input) {
  if (adapter.tools.shell.includes(tool)) return "shell";
  if (adapter.tools.file.includes(tool)) return "file";
  if (adapter.tools.read.includes(tool)) return "read";
  if (tool.startsWith("mcp__")) return "mcp";
  return Object.hasOwn(input, "command") ? "shell" : "other";
}

function shellText(payload, input) {
  for (const candidate of [payload.command_text, input.command, input.code]) if (typeof candidate === "string") return candidate;
  return null;
}

const distinct = (paths) => [...new Set(paths.flatMap(pathSpellings))];

function pathsOf(kind, input) {
  if (kind === "other") return distinct(directPaths(input));
  if (kind !== "file") return [];
  const named = distinct([...directPaths(input), ...patchPaths(input)]);
  return named.length === 0 ? [UNREADABLE_PATH] : named;
}

export function normalizeCall(adapter, payload, env = {}) {
  const input = isObject(payload.tool_input) ? payload.tool_input : {};
  const tool = typeof payload.tool_name === "string" ? payload.tool_name : "";
  const kind = kindOf(adapter, tool, input);
  const parentSessionId = payload.agent_kind === "sub" && isText(payload.parent_session_id) ? payload.parent_session_id : null;
  return Object.freeze({
    tool,
    kind,
    text: kind === "shell" ? shellText(payload, input) : null,
    paths: pathsOf(kind, input),
    name: kind === "mcp" || kind === "other" ? tool : null,
    fields: kind === "mcp" || kind === "other" ? input : null,
    cwd: isText(payload.cwd) ? payload.cwd : null,
    sessionId: adapter.sessionOf(payload, env),
    agentKind: parentSessionId === null ? "main" : "sub",
    parentSessionId,
    mode: isText(payload.permission_mode) ? payload.permission_mode : null,
    hasUI: typeof payload.has_ui === "boolean" ? payload.has_ui : null,
  });
}

export function engineCalls(call) {
  if (call.kind === "read") return [];
  if (call.kind === "shell") return [{ tool: "shell", text: call.text ?? "" }];
  if (call.kind === "file") return call.paths.map((path) => ({ tool: call.tool, path }));
  const fileEngines = call.paths.map((path) => ({ tool: FILE_STAND_IN, path, scope: true }));
  return [...fileEngines, { tool: "mcp", name: call.name, fields: call.fields }];
}
