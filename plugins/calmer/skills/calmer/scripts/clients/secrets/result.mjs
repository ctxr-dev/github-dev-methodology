import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fill, readCopy } from "../../core/secrets/status.mjs";
import { maskOmpResult, maskToolResult, recordUnknownShape } from "../../core/secrets/toolresult.mjs";
import { DEADLINE_MARGIN_MS } from "../hook-providers.mjs";
import { kitOf } from "./kit.mjs";

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

const noteUnknownShape = ({ kit, client, record }) => recordUnknownShape({ atomic: kit.atomic, home: kit.home, client, record, now: kit.now }).catch(() => undefined);

const options = (kit, client) => ({ masker: kit.masker, texts: kit.texts, startedAt: kit.startedAt, now: kit.now, deadlineMs: Math.max(0, kit.deadlineMs - DEADLINE_MARGIN_MS), onUnknown: (record) => noteUnknownShape({ kit, client, record }) });

async function maskClaude({ payload, kit }) {
  const response = payload.tool_response;
  const masked = await maskToolResult({ tool: payload.tool_name, response, ...options(kit, "claude") });
  return same(masked.value, response) ? { changed: false } : { changed: true, value: masked.value };
}

async function maskOmp({ payload, kit }) {
  const { content, details = null, isError = false } = payload.tool_response;
  const masked = await maskOmpResult({ event: { toolName: payload.tool_name, content, details, isError }, ...options(kit, "omp") });
  const value = { content: masked.content, details: masked.details, isError: masked.isError };
  return same(value, { content, details, isError }) ? { changed: false } : { changed: true, value };
}

export async function maskResult({ client, event, payload, ports }) {
  const kit = kitOf(ports);
  if (kit === null || payload?.tool_response === undefined || payload.tool_response === null) return { changed: false };
  if (client === "claude" && event === "PostToolUse") return maskClaude({ payload, kit });
  return client === "omp" ? maskOmp({ payload, kit }) : { changed: false };
}

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "data", "secrets");
const BINARY_TYPES = new Set(["image", "image_url", "input_image", "audio", "input_audio"]);
const BYTES_PER_MB = 1_048_576;

const isBinaryPart = (value) => ArrayBuffer.isView(value) || BINARY_TYPES.has(value.type);
const megabytes = (chars) => Math.max(0.1, chars / BYTES_PER_MB).toFixed(1);

function cutValue(value, texts) {
  if (typeof value === "string") return value.length === 0 ? value : fill(texts.cutNotice, { mb: megabytes(value.length) });
  if (Array.isArray(value)) return value.map((item) => cutValue(item, texts));
  if (value === null || typeof value !== "object" || isBinaryPart(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, cutValue(item, texts)]));
}

function cutResult(response, texts = readCopy(DATA_DIR)) {
  return cutValue(response, texts);
}

export function lateResult({ client, event, payload }) {
  const response = payload?.tool_response;
  if (response === undefined || response === null) return { changed: false };
  if (client === "claude" && event === "PostToolUse") return { changed: true, value: cutResult(response) };
  if (client === "omp" && (event === "PostToolUse" || event === "PostToolUseFailure")) {
    const { content = null, details = null, isError = false } = response;
    return { changed: true, value: { content: cutResult(content), details: cutResult(details), isError } };
  }
  return { changed: false };
}
