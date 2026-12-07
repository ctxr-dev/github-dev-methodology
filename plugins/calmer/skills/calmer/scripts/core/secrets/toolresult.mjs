import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { stateFile } from "../paths.mjs";
import { PEM_HOLD, WITHHELD, genericToken } from "./mask.mjs";
import { fill, readCopy } from "./status.mjs";

export const CHUNK_CHARS = 256 * 1024;
export const OVERLAP_CHARS = PEM_HOLD;
export const DEADLINE_MS = 40000;
export const STATED_LIMITS = Object.freeze({
  codex: "Codex hooks mask no tool result: shell, patch and MCP results reach the model as they are",
  failedCalls: "A failed call on Claude Code or Codex reaches the model as it is: only OMP can replace a failed result",
});
const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "data", "secrets");
const BINARY_TYPES = new Set(["image", "image_url", "input_image", "audio", "input_audio"]);
const KNOWN_KEYS = new Set([
  "stdout", "stderr", "interrupted", "isImage", "noOutputExpected", "type", "file", "filePath", "content", "numLines", "startLine", "totalLines",
  "mode", "numFiles", "filenames", "text", "details", "isError", "displayContent", "wallTimeMs", "exitCode", "trace", "script", "meta", "rawContent",
  "mcpMeta", "serverName", "toolName", "toolCallId",
]);
const HIGH_SURROGATE = /[\ud800-\udbff]/;
const UNKNOWN_CLIENTS = Object.freeze(["claude", "codex", "omp"]);
const KEPT_RECORDS = 50;
const KEPT_KEYS = 50;
const BYTES_PER_MB = 1_048_576;

const megabytes = (chars) => Math.max(0.1, chars / BYTES_PER_MB).toFixed(1);
const isBinaryPart = (value) => ArrayBuffer.isView(value) || BINARY_TYPES.has(value.type);

function notice(ctx, chars) {
  ctx.cut = true;
  return fill(ctx.texts.cutNotice, { mb: megabytes(chars) });
}

function chunkEnd(text, position) {
  const end = Math.min(position + CHUNK_CHARS, text.length);
  return end < text.length && HIGH_SURROGATE.test(text[end - 1]) ? end - 1 : end;
}

async function maskLong(text, ctx) {
  const stream = ctx.masker.createStream();
  let out = "";
  let position = 0;
  while (position < text.length) {
    const held = stream.tail.length;
    if (ctx.expired()) return `${out}${out.endsWith("\n") ? "" : "\n"}${notice(ctx, text.length - position + held)}`;
    const end = chunkEnd(text, position);
    const piece = await ctx.masker.mask(text.slice(position, end), { stream, final: end >= text.length });
    if (piece === WITHHELD) return `${out}${out.endsWith("\n") ? "" : "\n"}${notice(ctx, text.length - position + held)}`;
    out += piece;
    position = end;
  }
  return out;
}

async function reachesValue(keyed, prefixLength, ctx) {
  if (keyed.length > CHUNK_CHARS) return true;
  const { hits, complete } = await ctx.masker.scan(keyed, { profile: "mask" });
  return !complete || hits.some((hit) => hit.end > prefixLength);
}

async function maskLeaf(text, key, ctx) {
  if (text.length === 0) return text;
  if (ctx.expired()) return notice(ctx, text.length);
  const prefix = key === null ? "" : `${key}: `;
  const keyed = `${prefix}${text}`;
  const masked = keyed.length > CHUNK_CHARS ? await maskLong(keyed, ctx) : await ctx.masker.mask(keyed);
  if (masked === WITHHELD) return notice(ctx, text.length);
  if (prefix === "" || masked.startsWith(prefix)) return masked.slice(prefix.length);
  if (await reachesValue(keyed, prefix.length, ctx)) return genericToken(text.length);
  const alone = await ctx.masker.mask(text);
  return alone === WITHHELD ? notice(ctx, text.length) : alone;
}

async function maskKey(name, ctx) {
  const masked = await ctx.masker.mask(name);
  return masked === WITHHELD ? "[key withheld]" : masked;
}

function uniqueName(target, name) {
  let candidate = name;
  for (let copy = 2; candidate in target; copy += 1) candidate = `${name}#${copy}`;
  return candidate;
}

async function walkObject(value, ctx) {
  const out = {};
  for (const [name, item] of Object.entries(value)) {
    const shown = await maskKey(name, ctx);
    if (!KNOWN_KEYS.has(name)) ctx.unknownKeys.add(shown);
    out[uniqueName(out, shown)] = await walk(item, ctx, name);
  }
  return out;
}

async function walk(value, ctx, key) {
  if (typeof value === "string") return maskLeaf(value, key, ctx);
  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) out.push(await walk(item, ctx, key));
    return out;
  }
  if (value === null || typeof value !== "object" || isBinaryPart(value)) return value;
  return walkObject(value, ctx);
}

function context({ masker, texts, startedAt, now, deadlineMs }) {
  return { masker, texts, expired: () => now() - startedAt >= deadlineMs, cut: false, unknownKeys: new Set() };
}

export async function maskToolResult({ tool, response, masker, texts = readCopy(DATA_DIR), startedAt = Date.now(), now = Date.now, deadlineMs = DEADLINE_MS, onUnknown = null }) {
  const ctx = context({ masker, texts, startedAt, now, deadlineMs });
  const value = await walk(response, ctx, null);
  const keys = [...ctx.unknownKeys].sort();
  if (keys.length > 0 && onUnknown !== null) await onUnknown({ tool, keys });
  return { value, cut: ctx.cut, unknownShape: keys.length > 0 };
}

export async function maskOmpResult({ event, masker, ...options }) {
  const shared = { masker, tool: event.toolName, ...options };
  const content = await maskToolResult({ ...shared, response: event.content });
  const details = await maskToolResult({ ...shared, response: event.details ?? null });
  return { content: content.value, details: details.value, isError: event.isError === true, cut: content.cut || details.cut };
}

export const UNKNOWN_SHAPE_KIND = "mask-unknown";

const unknownShapeFile = (home, client) => stateFile(home, `${UNKNOWN_SHAPE_KIND}.${client}`);

function recordedShapes(atomic, path) {
  const found = atomic.readKind(UNKNOWN_SHAPE_KIND, path);
  const value = found.status === "ok" ? found.value : null;
  const known = value !== null && typeof value === "object" && Number.isInteger(value.count) && Array.isArray(value.records);
  return known ? value : { count: 0, records: [] };
}

export async function recordUnknownShape({ atomic, home, client, record, now }) {
  const path = unknownShapeFile(home, client);
  const before = recordedShapes(atomic, path);
  const entry = { tool: String(record.tool), keys: JSON.stringify(record.keys.slice(0, KEPT_KEYS)), at: new Date(now()).toISOString() };
  await atomic.writeKind(UNKNOWN_SHAPE_KIND, path, { v: ON_DISK_VERSION, count: before.count + 1, records: [...before.records, entry].slice(-KEPT_RECORDS) });
}

export function countUnknownShapes({ atomic, home }) {
  const counted = UNKNOWN_CLIENTS.map((client) => ({ client, count: recordedShapes(atomic, unknownShapeFile(home, client)).count }));
  return counted.filter(({ count }) => count > 0);
}
