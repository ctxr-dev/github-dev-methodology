import { maskOmpResult, maskToolResult } from "../../core/secrets/toolresult.mjs";
import { kitOf } from "./kit.mjs";

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

const options = (kit) => ({ masker: kit.masker, texts: kit.texts, startedAt: kit.startedAt, now: kit.now, deadlineMs: kit.deadlineMs });

async function maskClaude({ payload, kit }) {
  const response = payload.tool_response;
  const masked = await maskToolResult({ tool: payload.tool_name, response, ...options(kit) });
  return same(masked.value, response) ? { changed: false } : { changed: true, value: masked.value };
}

async function maskOmp({ payload, kit }) {
  const { content, details = null, isError = false } = payload.tool_response;
  const masked = await maskOmpResult({ event: { toolName: payload.tool_name, content, details, isError }, ...options(kit) });
  const value = { content: masked.content, details: masked.details, isError: masked.isError };
  return same(value, { content, details, isError }) ? { changed: false } : { changed: true, value };
}

export async function maskResult({ client, event, payload, ports }) {
  const kit = kitOf(ports);
  if (kit === null || payload?.tool_response === undefined || payload.tool_response === null) return { changed: false };
  if (client === "claude" && event === "PostToolUse") return maskClaude({ payload, kit });
  return client === "omp" ? maskOmp({ payload, kit }) : { changed: false };
}
