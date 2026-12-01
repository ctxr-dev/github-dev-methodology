import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [plugin] = process.argv.slice(2);
const { calls, hasUI, confirm, start = false } = JSON.parse(readFileSync(0, "utf8"));

const handlers = {};
const pi = {
  on: (name, handler) => (handlers[name] ??= []).push(handler),
  sendMessage: () => undefined,
  sendUserMessage: () => undefined,
  registerCommand: () => undefined,
};

const { default: extension } = await import(pathToFileURL(join(plugin, "omp", "extension.js")).href);
await extension(pi);

const contextOf = (asked) => ({
  cwd: process.cwd(),
  hasUI,
  sessionManager: { getSessionId: () => "e2e-omp" },
  ui: { confirm: async (title, text) => { asked.push({ title, text }); return confirm; }, notify: () => undefined },
});

if (start) await handlers.session_start[0]({ type: "session_start" }, contextOf([]));

const answers = [];
for (const [index, call] of calls.entries()) {
  const asked = [];
  const ctx = contextOf(asked);
  const result = await handlers.tool_call[0]({ type: "tool_call", toolName: call.tool, toolCallId: `c${index}`, input: call.input }, ctx);
  answers.push({ blocked: result?.block === true, reason: result?.reason ?? null, asked });
}
process.stdout.write(JSON.stringify(answers));
process.exit(0);
