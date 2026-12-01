import { createInterface } from "node:readline";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [plugin, width = "6"] = process.argv.slice(2);
const extension = (await import(pathToFileURL(join(plugin, "omp", "extension.js")).href)).default;

const handlers = {};
const host = { on: (name, handler) => (handlers[name] ??= []).push(handler), registerCommand: () => undefined, sendMessage: () => undefined, sendUserMessage: () => undefined };
await extension(host);

async function answer({ id, event, cwd, hasUI, sessionId }) {
  let question = null;
  const ctx = {
    cwd,
    hasUI,
    sessionManager: { getSessionId: () => sessionId },
    ui: { notify: () => undefined, confirm: async (_title, text) => ((question = text), false) },
  };
  const result = await handlers.tool_call[0](event, ctx);
  if (question !== null) return { id, decision: "ask", reason: question };
  if (result?.block === true) return { id, decision: "deny", reason: result.reason ?? "" };
  return { id, decision: "allow", reason: "" };
}

const calls = [];
for await (const line of createInterface({ input: process.stdin })) if (line !== "") calls.push(JSON.parse(line));

let next = 0;
async function worker() {
  while (next < calls.length) {
    const call = calls[next++];
    process.stdout.write(`${JSON.stringify(await answer(call))}\n`);
  }
}
await Promise.all(Array.from({ length: Number(width) }, worker));
process.exit(0);
