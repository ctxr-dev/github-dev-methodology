import { createHash } from "node:crypto";
import { readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { SEND_KIND } from "./contribute/record.mjs";
import { previewFile } from "./paths.mjs";

export const PREVIEW_VERSION = 2;
export const PREVIEW_TTL_MS = 30 * 60 * 1000;
export const TOUCH_TYPES = Object.freeze(["config", "path", "remote"]);
export const BASE_KEYS = Object.freeze(["v", "id", "kind", "digest", "touches", "created_at", "expires_at", "bound"]);
export const KIND_FIELDS = Object.freeze({
  "pr-round": Object.freeze(["repo", "pull", "headSha", "threads", "replies", "reviewers", "failedRuns", "steps"]),
  [SEND_KIND]: Object.freeze(["mode", "title", "body", "branch", "baseTip", "headSha", "forkLogin", "forkExists", "draft", "commits", "shas", "messages", "diffStat", "diff", "paths", "redaction", "writes"]),
  cleanup: Object.freeze(["branches"]),
});
const KIND_NAME = /^[a-z][a-z0-9-]*$/;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

export function previewDigest(preview) {
  const { id, digest, ...content } = preview;
  return createHash("sha256").update(canonicalJson(content)).digest("hex");
}

async function maskDeep(value, mask) {
  if (typeof value === "string") return String(await mask(value));
  if (Array.isArray(value)) return Promise.all(value.map((item) => maskDeep(item, mask)));
  if (!isObject(value)) return value;
  const masked = {};
  for (const [key, item] of Object.entries(value)) masked[key] = await maskDeep(item, mask);
  return masked;
}

const sessionIdOf = (session) => (session !== null && typeof session === "object" ? (session.parentId ?? session.id ?? null) : (session ?? null));

export async function buildPreview({ kind, touches, extra = {}, repo, session = null, home, now = Date.now(), mask, resolveHome = realpathSync }) {
  const clash = Object.keys(extra).filter((key) => BASE_KEYS.includes(key));
  if (clash.length > 0) throw new Error(`calmer: a preview cannot redefine ${clash.join(", ")}`);
  const content = await maskDeep({
    v: PREVIEW_VERSION, kind, touches, ...extra,
    created_at: new Date(now).toISOString(), expires_at: new Date(now + PREVIEW_TTL_MS).toISOString(),
    bound: { repo, session: sessionIdOf(session), home: resolveHome(home) },
  }, mask);
  const digest = previewDigest(content);
  const { v, kind: kindName, touches: touched, created_at: created, expires_at: expires, bound, ...rest } = content;
  return { v, id: digest.slice(0, 16), kind: kindName, digest, touches: touched, ...rest, created_at: created, expires_at: expires, bound };
}

function checkTouches(touches) {
  if (!Array.isArray(touches)) return ["touches must be an array"];
  return touches.flatMap((touch, index) => {
    const where = `touches[${index}]`;
    if (!isObject(touch) || !TOUCH_TYPES.includes(touch.type) || typeof touch.ref !== "string" || touch.ref === "") return [`${where} must be {type: config|path|remote, ref}`];
    if (touch.type !== "config") return [];
    return typeof touch.from === "string" && typeof touch.to === "string" ? [] : [`${where} is a config entry and needs from and to`];
  });
}

function checkBound(bound) {
  if (!isObject(bound)) return ["bound must be {repo, session, home}"];
  const problems = [];
  if (typeof bound.repo !== "string" || bound.repo === "") problems.push("bound.repo must be a non-empty string");
  if (bound.session !== null && typeof bound.session !== "string") problems.push("bound.session must be a string or null");
  if (typeof bound.home !== "string" || !bound.home.startsWith("/")) problems.push("bound.home must be an absolute path");
  return problems;
}

function checkTimes(preview) {
  if (!isTime(preview.created_at) || !isTime(preview.expires_at)) return ["created_at and expires_at must be timestamps"];
  const span = Date.parse(preview.expires_at) - Date.parse(preview.created_at);
  return span === PREVIEW_TTL_MS ? [] : ["expires_at must be 30 minutes after created_at"];
}

export function checkPreview(preview) {
  if (!isObject(preview)) return ["a preview must be an object"];
  const problems = BASE_KEYS.filter((key) => !(key in preview)).map((key) => `${key} is missing`);
  if (preview.v !== PREVIEW_VERSION) problems.push(`v must be ${PREVIEW_VERSION}`);
  if (!KIND_NAME.test(String(preview.kind))) problems.push("kind must be a lower-case name");
  if (!/^[0-9a-f]{64}$/.test(String(preview.digest))) problems.push("digest must be 64 hex digits");
  if (preview.id !== String(preview.digest).slice(0, 16)) problems.push("id must be the first 16 hex digits of the digest");
  problems.push(...checkTouches(preview.touches), ...checkTimes(preview), ...checkBound(preview.bound));
  for (const field of KIND_FIELDS[preview.kind] ?? []) if (!(field in preview)) problems.push(`kind ${preview.kind} needs the field ${field}`);
  return problems;
}

const refuse = (reason, message) => ({ ok: false, reason, message: `calmer: the preview is refused (${reason}): ${message}` });

export function verifyApply({ preview, id, kind, now = Date.now(), repo, session = null, home, resolveHome = realpathSync }) {
  const problems = checkPreview(preview);
  if (problems.length > 0) return refuse("malformed", problems.join("; "));
  if (preview.id !== id) return refuse("id", "this is not the preview that was asked for");
  if (kind !== undefined && preview.kind !== kind) return refuse("kind", `it is a ${preview.kind} preview, not a ${kind} preview`);
  if (previewDigest(preview) !== preview.digest) return refuse("digest", "the preview was edited, so its digest no longer matches");
  if (now > Date.parse(preview.expires_at)) return refuse("expired", "it is older than 30 minutes: make a new preview");
  if (preview.bound.repo !== repo) return refuse("repo", "it was made for another repository");
  if (preview.bound.home !== resolveHome(home)) return refuse("home", "it was made in another Calmer home");
  const sessionId = sessionIdOf(session);
  if (preview.bound.session !== null && preview.bound.session !== sessionId) return refuse("session", "it was made in another session");
  return { ok: true, bindingOff: preview.bound.session === null };
}

export function readStoredPreview({ atomic, home, id }) {
  const stored = atomic.readKind("preview", previewFile(home, id));
  return stored.status === "ok" ? stored.value : null;
}

function samePullRound(older, fresh) {
  return older.kind === "pr-round" && older.repo === fresh.repo && older.pull === fresh.pull && older.id !== fresh.id;
}

function storedPreviews(atomic, home) {
  let names;
  try {
    names = readdirSync(join(home, "previews"));
  } catch {
    return [];
  }
  return names.filter((name) => /^[0-9a-f]{16}\.json$/.test(name)).map((name) => readStoredPreview({ atomic, home, id: name.slice(0, -5) })).filter(Boolean);
}

export async function writePreview({ atomic, home, preview }) {
  const written = await atomic.writeKind("preview", previewFile(home, preview.id), preview);
  if (preview.kind === "pr-round") {
    for (const older of storedPreviews(atomic, home).filter((stored) => samePullRound(stored, preview))) atomic.removeKind("preview", previewFile(home, older.id));
  }
  return written;
}

export function isAuthorityChange(preview) {
  return preview.touches.some((touch) => touch.type === "config" && (touch.ref === "active" || touch.ref.startsWith("permissions.")));
}

export const touchSentence = (touch) => `${touch.ref}: ${touch.from} → ${touch.to}`;

export function askSentence(preview) {
  const parts = preview.touches.filter((touch) => touch.type === "config").map(touchSentence);
  if (preview.kind === "cleanup") {
    parts.push(...preview.touches.filter((touch) => touch.type === "path").map((touch) => `remove ${touch.ref}`));
    parts.push(...(preview.branches ?? []).map((branch) => `delete branch ${branch}`));
  }
  return parts.join("; ");
}
