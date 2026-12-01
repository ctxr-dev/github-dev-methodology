import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseRemote, repoId } from "../identity.mjs";
import { safeSegment } from "../paths.mjs";
import { UPSTREAM_TARGET } from "../ports.mjs";

export const RECORD_KIND = "contribute-record";
export const BUNDLE_KIND = "contribute-bundle";
export const PROOF_KIND = "contribute-proof";
export const TEXT_KIND = "contribute-text";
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

function readObject(path) {
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

export function readRecord({ home, id }) {
  const record = readObject(recordFile(home, id));
  return record !== null && typeof record.id === "string" ? record : null;
}

export function listRecords({ home }) {
  let names;
  try {
    names = readdirSync(contribRoot(home)).sort();
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    try {
      return [readRecord({ home, id: name })].filter((record) => record !== null);
    } catch {
      return [];
    }
  });
}

export const readProof = ({ home, id }) => readObject(proofFile(home, id));
export const readBundle = ({ home, id }) => readObject(bundleFile(home, id));

export const writeRecord = ({ atomic, home, record }) => atomic.writeKind(RECORD_KIND, recordFile(home, record.id), record);
export const writeBundle = ({ atomic, home, id, bundle }) => atomic.writeKind(BUNDLE_KIND, bundleFile(home, id), bundle);
export const writeProof = ({ atomic, home, id, proof }) => atomic.writeKind(PROOF_KIND, proofFile(home, id), { v: RECORD_VERSION, ...proof });
export const storedTextFile = (home, id) => join(contribDir(home, id), "text.json");
export const readStoredText = ({ home, id }) => readObject(storedTextFile(home, id));
export const writeStoredText = ({ atomic, home, id, text }) => atomic.writeKind(TEXT_KIND, storedTextFile(home, id), { v: RECORD_VERSION, ...text });

export function nextFixKey({ home }) {
  const numbers = listRecords({ home }).map((record) => FIX_KEY.exec(String(record.key))?.[1]).filter((digits) => digits !== undefined).map(Number);
  return `FIX-${Math.max(0, ...numbers) + 1}`;
}
