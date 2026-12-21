import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { FilesystemRefused } from "../doctor-checks/core-seams.mjs";
import { parseRemote, repoId } from "../identity.mjs";
import { safeSegment } from "../paths.mjs";
import { UPSTREAM_TARGET } from "../ports.mjs";

export const RECORD_KIND = "contribute-record";
export const BUNDLE_KIND = "contribute-bundle";
export const PROOF_KIND = "contribute-proof";
export const SEND_KIND = "contribute-send";
export const RECORD_VERSION = 2;
export const UPSTREAM = Object.freeze(parseRemote(`https://${UPSTREAM_TARGET}`));
export const UPSTREAM_SLUG = `${UPSTREAM.owner}/${UPSTREAM.repo}`;
export const UPSTREAM_ID = repoId(UPSTREAM);
export const UPSTREAM_URL = `https://${UPSTREAM_TARGET}.git`;
const FIX_KEY = /^FIX-(\d+)$/;

export const cloneDir = (home) => join(home, "clones", UPSTREAM.host, UPSTREAM.owner, UPSTREAM.repo);
export const contribRoot = (home) => join(home, "contrib");
export const contribDir = (home, id) => join(contribRoot(home), safeSegment(id));
export const recordFile = (home, id) => join(contribDir(home, id), "record.json");
export const bundleFile = (home, id) => join(contribDir(home, id), "bundle.json");
export const proofFile = (home, id) => join(contribDir(home, id), "proof.json");

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

const UNREADABLE = "a file of a contribution in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor";
const unreadable = () => new FilesystemRefused(UNREADABLE);
const absent = (error) => error.code === "ENOENT" || error.code === "ENOTDIR";

function readJson(path) {
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (error) {
    if (absent(error)) return undefined;
    throw unreadable();
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw unreadable();
  }
}

function readObject(path) {
  const value = readJson(path);
  return isObject(value) ? value : null;
}

const isPullNumber = (value) => value === null || (Number.isInteger(value) && value > 0);

export function readRecord({ home, id }) {
  const record = readJson(recordFile(home, id));
  if (record === undefined) return null;
  if (!isObject(record) || typeof record.id !== "string" || !isPullNumber(record.pull)) throw unreadable();
  return record;
}

function isSafeName(name) {
  try {
    safeSegment(name);
    return true;
  } catch {
    return false;
  }
}

export function listRecords({ home }) {
  let names;
  try {
    names = readdirSync(contribRoot(home)).sort();
  } catch (error) {
    if (absent(error)) return [];
    throw unreadable();
  }
  return names.filter(isSafeName).map((name) => readRecord({ home, id: name })).filter((record) => record !== null);
}

export const readBundle = ({ home, id }) => readObject(bundleFile(home, id));

export const writeRecord = ({ atomic, home, record }) => atomic.writeKind(RECORD_KIND, recordFile(home, record.id), record);
export const writeBundle = ({ atomic, home, id, bundle }) => atomic.writeKind(BUNDLE_KIND, bundleFile(home, id), bundle);
export const writeProof = ({ atomic, home, id, proof }) => atomic.writeKind(PROOF_KIND, proofFile(home, id), { v: RECORD_VERSION, ...proof });

export function nextFixKey({ home }) {
  const numbers = listRecords({ home }).map((record) => FIX_KEY.exec(String(record.key))?.[1]).filter((digits) => digits !== undefined).map(Number);
  return `FIX-${Math.max(0, ...numbers) + 1}`;
}
