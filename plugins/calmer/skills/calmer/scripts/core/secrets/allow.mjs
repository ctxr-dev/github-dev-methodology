import { createHash, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { homeTree, stateFile } from "../paths.mjs";
import { ALLOW_VERSION, KEY_BYTES, allowMac, readAllowlist } from "./allow-read.mjs";

export const KEY_KIND = "secrets-key";
export const ALLOW_KIND = "secrets-allow";
export const BLOCK_KIND = "scan-block";
export const DEFAULT_DAYS = 30;
export const MAX_DAYS = 365;
export const RECORD_DAYS = 30;
const DAY_MS = 86_400_000;
const ID_FORM = /^[0-9a-f]{4,64}$/;
const SALT_FORM = /^[0-9a-f]{16,}$/;
const MAC_FORM = /^[0-9a-f]{64}$/;
const FIRST_ID_LENGTH = 4;
const SALT_BYTES = 16;

export class AllowError extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "AllowError";
  }
}

export const keyPath = (home) => homeTree(home).secretsKey;
export const allowPath = (home) => homeTree(home).secretsAllow;
export const blockFolder = (home) => stateFile(home, "scan", "block");
export const blockPath = (home, id) => stateFile(home, "scan", "block", `${id}.json`);
export const isRecordId = (text) => ID_FORM.test(String(text));

export function loadKey(home, read = readFileSync) {
  try {
    const bytes = read(keyPath(home));
    return bytes.length === KEY_BYTES ? Buffer.from(bytes) : null;
  } catch {
    return null;
  }
}

export async function ensureKey({ home, atomic, read = readFileSync, random = randomBytes }) {
  const present = loadKey(home, read);
  if (present !== null) return present;
  await atomic.createExclusive(KEY_KIND, keyPath(home), random(KEY_BYTES));
  const winner = loadKey(home, read);
  if (winner === null) throw new AllowError("secrets.key could not be created or does not hold 32 bytes");
  return winner;
}

export async function purgeOld({ atomic, kind, folder, now = Date.now(), list = readdirSync }) {
  let names;
  try {
    names = list(folder);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names.filter((entry) => entry.endsWith(".json"))) {
    const path = join(folder, name);
    const found = atomic.readKind(kind, path);
    const age = found.status === "ok" ? now - Date.parse(found.value?.at) : Number.NaN;
    if (age > RECORD_DAYS * DAY_MS) {
      atomic.removeKind(kind, path);
      removed += 1;
    }
  }
  return removed;
}

export async function writeBlockRecord({ home, atomic, hit, now = Date.now(), random = randomBytes, read = readFileSync }) {
  const key = await ensureKey({ home, atomic, read, random });
  const salt = random(SALT_BYTES).toString("hex");
  const mac = allowMac(key, { salt, rule: hit.rule }, hit.value);
  for (let length = FIRST_ID_LENGTH; length <= mac.length; length += 2) {
    const id = mac.slice(0, length);
    const path = blockPath(home, id);
    if (atomic.readKind(BLOCK_KIND, path).status !== "missing") continue;
    const at = new Date(now).toISOString();
    await atomic.writeKind(BLOCK_KIND, path, { v: ON_DISK_VERSION, id, rule: hit.rule, repo: hit.repo, file: hit.file, salt, mac, preview: hit.preview, at });
    await purgeOld({ atomic, kind: BLOCK_KIND, folder: blockFolder(home), now }).catch(() => 0);
    return id;
  }
  throw new AllowError("no free block id");
}

export async function recordBlock(options) {
  try {
    return { id: await writeBlockRecord(options) };
  } catch {
    return { id: null };
  }
}

export function readBlockRecord({ home, atomic, id }) {
  if (!isRecordId(id)) return null;
  const found = atomic.readKind(BLOCK_KIND, blockPath(home, id));
  const record = found.status === "ok" ? found.value : null;
  if (record === null || typeof record !== "object") return null;
  const texts = [record.rule, record.repo, record.file, record.preview, record.at].every((field) => typeof field === "string");
  return texts && record.id === id && SALT_FORM.test(record.salt ?? "") && MAC_FORM.test(record.mac ?? "") ? record : null;
}

export function lifetimeDays(requested) {
  if (requested === undefined || requested === null) return DEFAULT_DAYS;
  if (!Number.isInteger(requested) || requested < 1) throw new AllowError(`${requested} is not a number of days`);
  return Math.min(requested, MAX_DAYS);
}

export function liveEntries({ home, atomic, now = Date.now() }) {
  const found = atomic.readKind(ALLOW_KIND, allowPath(home));
  const entries = found.status === "ok" && Array.isArray(found.value?.entries) ? found.value.entries : [];
  return entries.filter((entry) => Date.parse(entry?.expiresAt) > now);
}

export async function addEntry({ home, atomic, record, days, now = Date.now() }) {
  const lifetime = lifetimeDays(days);
  const entry = {
    id: record.id,
    salt: record.salt,
    mac: record.mac,
    rule: record.rule,
    repo: record.repo,
    file: record.file,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + lifetime * DAY_MS).toISOString(),
  };
  const others = liveEntries({ home, atomic, now }).filter((existing) => existing.id !== entry.id);
  await atomic.writeKind(ALLOW_KIND, allowPath(home), { v: ALLOW_VERSION, entries: [...others, entry] });
  return entry;
}

export function allowDigest({ home, atomic, now = Date.now() }) {
  const lines = liveEntries({ home, atomic, now }).map((entry) => `${entry.id}\n${entry.expiresAt}`).sort();
  return createHash("sha256").update(JSON.stringify(lines)).digest("hex");
}

export const loadAllowlist = ({ home, now = Date.now(), read = readFileSync }) => readAllowlist({ path: allowPath(home), keyPath: keyPath(home), now, read });
