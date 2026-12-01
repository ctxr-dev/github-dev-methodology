import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";

export const KEY_BYTES = 32;
export const ALLOW_VERSION = 2;

const HEX_SALT = /^[0-9a-f]{16,}$/;
const HEX_MAC = /^[0-9a-f]{64}$/;
const NOTHING = () => false;

export function allowMac(key, entry, value) {
  return createHmac("sha256", key)
    .update(Buffer.from(entry.salt, "hex"))
    .update(entry.rule, "utf8")
    .update(Buffer.from([0]))
    .update(value, "utf8")
    .digest("hex");
}

const inert = (reason) => Object.freeze({ ok: false, reason, active: 0, covers: NOTHING });

function readJson(read, path) {
  try {
    return JSON.parse(String(read(path)));
  } catch {
    return null;
  }
}

function readKey(read, path) {
  try {
    const key = read(path);
    return key.length === KEY_BYTES ? Buffer.from(key) : null;
  } catch {
    return null;
  }
}

const wellFormed = (entry) =>
  entry !== null &&
  typeof entry === "object" &&
  [entry.rule, entry.repo, entry.file, entry.expiresAt].every((field) => typeof field === "string") &&
  HEX_SALT.test(entry.salt ?? "") &&
  HEX_MAC.test(entry.mac ?? "") &&
  Number.isFinite(Date.parse(entry.expiresAt));

function verified(key, entry, value) {
  const expected = Buffer.from(allowMac(key, entry, value), "hex");
  return timingSafeEqual(expected, Buffer.from(entry.mac, "hex"));
}

export function readAllowlist({ path, keyPath, now = Date.now(), read = readFileSync } = {}) {
  const key = readKey(read, keyPath);
  if (key === null) return inert("secrets.key is missing or is not 32 bytes, so every entry is inert");
  const document = readJson(read, path);
  if (document === null || document.v !== ALLOW_VERSION || !Array.isArray(document.entries)) return inert("secrets-allow.json is missing or not readable");
  const live = document.entries.filter((entry) => wellFormed(entry) && Date.parse(entry.expiresAt) > now);
  const covers = ({ rule, value, repo, file }) =>
    typeof value === "string" && live.some((entry) => entry.rule === rule && entry.repo === repo && entry.file === file && verified(key, entry, value));
  return Object.freeze({ ok: true, reason: null, active: live.length, covers });
}
