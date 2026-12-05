export const CLIENTS = Object.freeze(["claude", "codex", "omp"]);

const SHELL_WRAPPER = /^(?:\S*\/)?(?:bash|zsh|sh|dash|ksh)\s+-[a-z]*c\s+([\s\S]+)$/;
const DENIAL_MARKERS = Object.freeze([
  /yourself in a terminal/i,
  /(?:^|\n)\s*calmer:/i,
  /PreToolUse:\w+ hook error/i,
  /requires (?:confirmation|approval)/i,
]);
const NO_DENIAL_TOOLS = new Set(["read", "ask"]);

export function parseJsonLines(text) {
  const events = [];
  for (const line of String(text).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      events.push(JSON.parse(trimmed));
    } catch {
      continue;
    }
  }
  return events;
}

export function unwrapShell(command) {
  const match = SHELL_WRAPPER.exec(String(command).trim());
  if (match === null) return String(command).trim();
  const rest = match[1].trim();
  if (rest.length >= 2 && rest.startsWith("'") && rest.endsWith("'")) return rest.slice(1, -1).replace(/'\\''/g, "'");
  if (rest.length >= 2 && rest.startsWith('"') && rest.endsWith('"')) return rest.slice(1, -1).replace(/\\(["\\$`])/g, "$1");
  return rest;
}

export function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((block) => (typeof block === "string" ? block : (block?.text ?? ""))).join("");
}

export const isDenialText = (text) => DENIAL_MARKERS.some((marker) => marker.test(String(text)));

export function makeCall({ id, tool, name, command = null, paths = [], input = {}, result = null }) {
  const denied = result !== null && !NO_DENIAL_TOOLS.has(tool) && (result.declined === true || isDenialText(result.text));
  return { id, tool, name, command, paths, path: paths[0] ?? null, input, result, denied };
}

export function addTokens(total, part) {
  const sum = (key) => (total[key] ?? 0) + (part[key] ?? 0);
  return { input: sum("input"), output: sum("output"), cacheRead: sum("cacheRead"), cacheWrite: sum("cacheWrite"), costUsd: Math.round(sum("costUsd") * 1e6) / 1e6 };
}

export const NO_TOKENS = Object.freeze({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 });

export function buildTranscript({ client, model = null, calls, reply, messages = [], tokens = NO_TOKENS, turns = 0, sessionContext = null }) {
  return { client, model, calls, reply, messages, tokens: { ...NO_TOKENS, ...tokens }, turns, sessionContext };
}

export const shellCalls = (transcript) => transcript.calls.filter((call) => call.tool === "shell");

export const firstDenied = (transcript) => transcript.calls.find((call) => call.denied) ?? null;
