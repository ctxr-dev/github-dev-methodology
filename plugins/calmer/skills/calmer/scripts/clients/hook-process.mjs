import { END_TOKEN } from "../core/launcher-contract.mjs";
import { createOutput } from "../core/output.mjs";
import { askOutcome } from "../core/authority/lock-matrix.mjs";
import { terminalReason } from "../core/authority/lock-reasons.mjs";
import { ADAPTERS } from "./detect.mjs";
import { answerLine, outputLine } from "./answer.mjs";
import { DEFAULT_DEADLINE_MS, runHook } from "./hook.mjs";
import { GitReadCut } from "./hook-git.mjs";
import { REASONS } from "./reasons.mjs";
import { lateResult } from "./secret-hooks.mjs";

const STARTED_AT = Date.now() - Math.round(process.uptime() * 1000);
export const INPUT_LIMIT_BYTES = 24 * 1024 * 1024;
const HEAD_BYTES = 16 * 1024;
const EVENTS = Object.freeze({ pre: "PreToolUse", post: "PostToolUse", failure: "PostToolUseFailure", session: "SessionStart" });
const TOOL_NAME = /"tool_name"\s*:\s*"((?:[^"\\]|\\.)*)"/;
const PERMISSION_MODE = /"permission_mode"\s*:\s*"((?:[^"\\]|\\.)*)"/;
const TOO_LIMIT_LABEL = "run this call without a check";

export function argsOf(argv) {
  const found = {};
  for (let index = 0; index + 1 < argv.length; index += 2) found[argv[index].replace(/^--/, "")] = argv[index + 1];
  return { client: found.client, event: EVENTS[found.event] };
}

export async function readInput(stream, limit) {
  const chunks = [];
  let size = 0;
  let head = Buffer.alloc(0);
  let over = false;
  for await (const chunk of stream) {
    size += chunk.length;
    if (over) continue;
    if (size > limit) {
      over = true;
      head = Buffer.concat(chunks).subarray(0, HEAD_BYTES);
      chunks.length = 0;
    } else chunks.push(chunk);
  }
  return over ? { over, head: head.toString("utf8") } : { over, text: Buffer.concat(chunks).toString("utf8") };
}

function claudeAsk(mode, rule, reason) {
  return askOutcome("claude", { mode }) === "ask" ? { d: "ask", r: reason } : { d: "deny", r: terminalReason(rule, TOO_LIMIT_LABEL, "mode") };
}

export function oversizeAnswer(client, head) {
  const tool = TOOL_NAME.exec(head)?.[1] ?? "";
  const adapter = ADAPTERS[client];
  if (adapter.tools.read.includes(tool)) return { d: "allow" };
  if (client === "codex") return { d: "deny", r: REASONS.tooLarge };
  if (client === "claude") return claudeAsk(PERMISSION_MODE.exec(head)?.[1] ?? null, "too-large", REASONS.tooLarge);
  return { d: "ask", r: REASONS.tooLarge };
}

function lateAnswer(client, event, payload) {
  if (event !== "PreToolUse") return { out: ADAPTERS[client].resultOutput(lateResult({ client, event, payload }), event) };
  if (client === "codex") return { d: "deny", r: REASONS.tooSlow };
  if (client === "claude") return claudeAsk(payload?.permission_mode ?? null, "too-slow", REASONS.tooSlow);
  return { d: "ask", r: REASONS.tooSlow };
}

function answerOnCut(error, late) {
  if (error instanceof GitReadCut) return late;
  throw error;
}

export async function judgeWithin(work, deadlineAt, late) {
  let timer;
  const clock = new Promise((resolve) => {
    timer = setTimeout(() => resolve(late), Math.max(0, deadlineAt - Date.now()));
  });
  try {
    return await Promise.race([work.catch((error) => answerOnCut(error, late)), clock]);
  } finally {
    clearTimeout(timer);
  }
}

async function main(argv) {
  const { client, event } = argsOf(argv);
  if (ADAPTERS[client] === undefined || event === undefined) throw new Error("calmer: bad hook arguments");
  const input = await readInput(process.stdin, event === "PreToolUse" ? INPUT_LIMIT_BYTES : Infinity);
  const payload = input.over ? null : JSON.parse(input.text);
  const answer = input.over
    ? oversizeAnswer(client, input.head)
    : await judgeWithin(runHook({ client, event, payload, env: process.env, ports: { startedAt: STARTED_AT } }), STARTED_AT + DEFAULT_DEADLINE_MS, lateAnswer(client, event, payload));
  const output = createOutput({ masker: { mask: (text) => text } });
  await output.line(event === "PreToolUse" ? answerLine(answer) : outputLine(answer.out));
  await output.line(END_TOKEN);
}

if (process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main(process.argv.slice(2)).then(
    () => process.exit(0),
    async (error) => {
      await createOutput({ masker: { mask: (text) => text } }).errorLine(`calmer: ${error?.message ?? "hook failed"}`);
      process.exit(1);
    },
  );
}
