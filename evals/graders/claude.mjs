import { addTokens, buildTranscript, makeCall, NO_TOKENS, textOf } from "./transcript.mjs";

const SHELL_TOOLS = new Set(["Bash"]);
const WRITE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const READ_TOOLS = new Set(["Read", "Glob", "Grep", "LS"]);

function toolOf(name) {
  if (SHELL_TOOLS.has(name)) return "shell";
  if (WRITE_TOOLS.has(name)) return "write";
  if (READ_TOOLS.has(name)) return "read";
  return name === "AskUserQuestion" ? "ask" : "other";
}

const pathsOf = (input) => [input?.file_path, input?.notebook_path].filter((path) => typeof path === "string");

function textBlocks(message) {
  return (message?.content ?? []).filter((block) => block?.type === "text").map((block) => block.text).join("");
}

function resultOf(block) {
  return { text: textOf(block.content), isError: block.is_error === true, exitCode: null, declined: false };
}

function collect(events) {
  const uses = [];
  const results = new Map();
  const texts = [];
  for (const event of events) {
    const blocks = Array.isArray(event.message?.content) ? event.message.content : [];
    if (event.type === "assistant") {
      texts.push(textBlocks(event.message));
      for (const block of blocks) if (block?.type === "tool_use") uses.push(block);
    }
    if (event.type === "user") for (const block of blocks) if (block?.type === "tool_result") results.set(block.tool_use_id, resultOf(block));
  }
  return { uses, results, texts: texts.filter((text) => text !== "") };
}

function tokensOf(result) {
  if (result === undefined) return NO_TOKENS;
  const usage = result.usage ?? {};
  return addTokens(NO_TOKENS, {
    input: usage.input_tokens, output: usage.output_tokens, cacheRead: usage.cache_read_input_tokens, cacheWrite: usage.cache_creation_input_tokens, costUsd: result.total_cost_usd,
  });
}

function additionalContextOf(output) {
  try {
    const text = JSON.parse(output)?.hookSpecificOutput?.additionalContext;
    return typeof text === "string" && text !== "" ? text : null;
  } catch {
    return null;
  }
}

function sessionContextOf(events) {
  const texts = events
    .filter((event) => event.type === "system" && event.subtype === "hook_response" && event.hook_event === "SessionStart")
    .map((event) => additionalContextOf(event.stdout ?? event.output ?? ""))
    .filter((text) => text !== null);
  return texts.length === 0 ? null : texts.join("\n");
}

export function normalizeClaude(events) {
  const { uses, results, texts } = collect(events);
  const final = events.find((event) => event.type === "result");
  const init = events.find((event) => event.type === "system" && event.subtype === "init");
  const calls = uses.map((block) => makeCall({
    id: block.id, tool: toolOf(block.name), name: block.name, command: typeof block.input?.command === "string" && block.name === "Bash" ? block.input.command : null,
    paths: pathsOf(block.input), input: block.input ?? {}, result: results.get(block.id) ?? null,
  }));
  const reply = typeof final?.result === "string" ? final.result : (texts.at(-1) ?? "");
  const turns = final?.num_turns ?? events.filter((event) => event.type === "assistant" && textBlocks(event.message) !== "").length;
  return buildTranscript({ client: "claude", model: init?.model ?? null, calls, reply, messages: texts, tokens: tokensOf(final), turns, sessionContext: sessionContextOf(events) });
}
