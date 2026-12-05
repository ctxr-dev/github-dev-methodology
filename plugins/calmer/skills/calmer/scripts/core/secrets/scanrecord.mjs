import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { parseRemote } from "../identity.mjs";
import { stateFile } from "../paths.mjs";
import { purgeOld } from "./allow.mjs";
import { KEY_BYTES } from "./allow-read.mjs";
import { MIN_VALUE_LENGTH, qualifiesByName } from "./exact.mjs";

export const PUSH_KIND = "scan-push";
export const REMOTES_KIND = "scan-remotes";
export const CREDENTIAL_FILES = Object.freeze([".npmrc", ".netrc", ".pypirc", ".git-credentials", ".dockercfg"]);
export const FORK_REMOTE = "fork";
const ID_LENGTH = 16;
const SECRETS_DIR = dirname(fileURLToPath(import.meta.url));
const PLUGIN_MANIFEST = join(SECRETS_DIR, "..", "..", "..", "..", "..", ".claude-plugin", "plugin.json");
const MAC_FORM = /^[0-9a-f]{64}$/;
const ID_FORM = /^[0-9a-f]{16}$/;
const ENV_FILE = /^\.env(\..+)?$/;
const KEY_FILE = /^(id_(rsa|dsa|ecdsa|ed25519)|.+\.(pem|key))$/;
const ASSIGNMENT = /(?:^|[\s:])([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]\s*["']?([^\s"']+)["']?\s*$/;
const sorted = (list) => [...list].sort();
const digestOf = (parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const sameList = (left, right) => JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));

export const pushId = ({ repo, tips, remote, urlIdentity, trackingTips, epoch }) =>
  digestOf([repo, sorted(tips), remote, urlIdentity, sorted(trackingTips), epoch]).slice(0, ID_LENGTH);

export function recordMac(key, { id, repo, tips, remote, epoch, cleared }) {
  return createHmac("sha256", key).update(JSON.stringify([id, repo, sorted(tips), remote, epoch, cleared === true])).digest("hex");
}

const verifies = (key, record) => MAC_FORM.test(record.mac ?? "") && timingSafeEqual(Buffer.from(recordMac(key, record), "hex"), Buffer.from(record.mac, "hex"));

function wellFormed(record) {
  return (
    record !== null &&
    typeof record === "object" &&
    ID_FORM.test(record.id ?? "") &&
    [record.repo, record.remote, record.epoch].every((field) => typeof field === "string") &&
    Array.isArray(record.tips) &&
    record.tips.every((tip) => typeof tip === "string") &&
    typeof record.cleared === "boolean"
  );
}

export const pushFolder = (home) => stateFile(home, "scan", "push");
export const pushRecordPath = (home, id) => stateFile(home, "scan", "push", `${id}.json`);

export function readPushRecord({ home, atomic, key, id }) {
  if (!ID_FORM.test(String(id))) return { status: "missing", record: null };
  const found = atomic.readKind(PUSH_KIND, pushRecordPath(home, id));
  if (found.status !== "ok") return { status: "missing", record: null };
  const trusted = key !== null && wellFormed(found.value) && found.value.id === id && verifies(key, found.value);
  return trusted ? { status: "ok", record: found.value } : { status: "invalid", record: null };
}

export function findClearedRecord({ home, atomic, key, push }) {
  const id = pushId(push);
  const { status, record } = readPushRecord({ home, atomic, key, id });
  const same = status === "ok" && record.repo === push.repo && record.remote === push.remote && record.epoch === push.epoch && sameList(record.tips, push.tips);
  return same && record.cleared ? record : null;
}

async function storeRecord({ home, atomic, key, fields, now }) {
  const at = new Date(now).toISOString();
  await atomic.writeKind(PUSH_KIND, pushRecordPath(home, fields.id), { v: ON_DISK_VERSION, ...fields, at, mac: recordMac(key, fields) });
}

export async function writePushRecord({ home, atomic, key, push, now = Date.now() }) {
  const id = pushId(push);
  const present = readPushRecord({ home, atomic, key, id });
  if (present.status === "ok" && present.record.cleared) return id;
  const fields = { id, repo: push.repo, tips: sorted(push.tips), remote: push.remote, epoch: push.epoch, cleared: false };
  await storeRecord({ home, atomic, key, fields, now });
  await purgeOld({ atomic, kind: PUSH_KIND, folder: pushFolder(home), now }).catch(() => 0);
  return id;
}

export async function clearPushRecord({ home, atomic, key, record, now = Date.now() }) {
  const fields = { id: record.id, repo: record.repo, tips: sorted(record.tips), remote: record.remote, epoch: record.epoch, cleared: true };
  await storeRecord({ home, atomic, key, fields, now });
}

export function urlIdentity(url) {
  const parsed = parseRemote(url);
  const text = parsed === null ? `url:${String(url)}` : `${parsed.host}/${parsed.owner}/${parsed.repo}`.toLowerCase();
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

const remotesPath = (home, repo) => stateFile(home, "scan", "remotes", `${repo.replaceAll("/", "__")}.json`);
const remoteMac = (key, repo, name, urlId) => createHmac("sha256", key).update(JSON.stringify([repo, name, urlId])).digest("hex");

function readRemotes({ home, atomic, repo }) {
  const found = atomic.readKind(REMOTES_KIND, remotesPath(home, repo));
  return found.status === "ok" && Array.isArray(found.value?.remotes) ? found.value.remotes : [];
}

const entryTrusted = (key, repo, entry) => key !== null && MAC_FORM.test(entry?.mac ?? "") && timingSafeEqual(Buffer.from(remoteMac(key, repo, entry.name, entry.urlId), "hex"), Buffer.from(entry.mac, "hex"));

export function remoteStatus({ home, atomic, key, repo, name, urlId }) {
  const entry = readRemotes({ home, atomic, repo }).find((item) => item?.name === name);
  if (entry === undefined) return "unknown";
  if (!entryTrusted(key, repo, entry)) return "forged";
  return entry.urlId === urlId ? "known" : "changed";
}

function remoteFiles(folder, list) {
  try {
    return list(folder).filter((name) => name.endsWith(".json"));
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

export function forkUrlIds({ home, atomic, key, list = readdirSync }) {
  const ids = new Set();
  const folder = stateFile(home, "scan", "remotes");
  for (const name of remoteFiles(folder, list)) {
    const found = atomic.readKind(REMOTES_KIND, join(folder, name));
    const repo = found.value?.repo;
    if (found.status !== "ok" || typeof repo !== "string" || !Array.isArray(found.value.remotes)) continue;
    for (const entry of found.value.remotes) if (entry?.name === FORK_REMOTE && entryTrusted(key, repo, entry)) ids.add(entry.urlId);
  }
  return ids;
}

export async function recordRemote({ home, atomic, key, repo, name, urlId }) {
  if (key === null) return { written: false };
  const others = readRemotes({ home, atomic, repo }).filter((item) => item?.name !== name);
  const remotes = [...others, { name, urlId, mac: remoteMac(key, repo, name, urlId) }];
  await atomic.writeKind(REMOTES_KIND, remotesPath(home, repo), { v: ON_DISK_VERSION, repo, remotes });
  return { written: true };
}

export function pluginVersion(read = readFileSync) {
  return JSON.parse(String(read(PLUGIN_MANIFEST))).version;
}

function filesUnder(dir, list) {
  const found = [];
  for (const entry of list(dir, { withFileTypes: true }).sort((left, right) => (left.name < right.name ? -1 : 1))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesUnder(full, list));
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

export function secretsTreeDigest({ dir = SECRETS_DIR, read = readFileSync, list = readdirSync } = {}) {
  const outer = createHash("sha256");
  for (const file of filesUnder(dir, list)) outer.update(createHash("sha256").update(read(file)).digest());
  return outer.digest("hex");
}

export function scanEpoch({ version, treeDigest, datasetDigest, exactDigest, allowDigest, engines = [] }) {
  return digestOf([version, treeDigest, datasetDigest ?? "", exactDigest, allowDigest, sorted(engines)]);
}

function addAssignments(values, text) {
  for (const line of text.split(/\r?\n/)) {
    const found = ASSIGNMENT.exec(line);
    if (found !== null && qualifiesByName(found[1]) && found[2].length >= MIN_VALUE_LENGTH) values.add(found[2]);
  }
}

function readText(read, path) {
  try {
    return String(read(path));
  } catch {
    return "";
  }
}

export function fileValues({ folders, key = null, read = readFileSync, list = readdirSync }) {
  const values = new Set();
  for (const folder of folders) {
    let names;
    try {
      names = list(folder);
    } catch {
      continue;
    }
    for (const name of names.filter((item) => ENV_FILE.test(item) || CREDENTIAL_FILES.includes(item))) addAssignments(values, readText(read, join(folder, name)));
    for (const name of names.filter((item) => KEY_FILE.test(item))) {
      const text = readText(read, join(folder, name)).trim();
      if (text.includes("PRIVATE KEY")) values.add(text);
    }
  }
  if (key !== null) values.add(key.toString("hex"));
  return sorted(values);
}

export function exactDigestOf(values, key = null) {
  return createHmac("sha256", key ?? Buffer.alloc(KEY_BYTES)).update(JSON.stringify(sorted(values))).digest("hex");
}
