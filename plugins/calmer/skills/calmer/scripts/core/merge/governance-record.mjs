import { join } from "node:path";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { repoLayerDir } from "../paths.mjs";

export const RECORD_KIND = "change-host-fingerprint";
export const RECORD_FILE = "fingerprint.json";

const DIGEST = /^[0-9a-f]{64}$/;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export const fingerprintFileIn = (layerDir) => join(layerDir, RECORD_FILE);
export const fingerprintFile = (home, identity) => fingerprintFileIn(repoLayerDir(home, identity));

function statusOf(value) {
  if (!isObject(value) || value.v !== ON_DISK_VERSION) return "invalid";
  if (!Object.hasOwn(value, "fingerprint")) return "unwritten";
  const ours = DIGEST.test(String(value.fingerprint)) && (value.nodeId === null || typeof value.nodeId === "string") && isObject(value.watched);
  return ours ? "stored" : "invalid";
}

export function loadRecord({ atomic, path }) {
  const found = atomic.readKind(RECORD_KIND, path);
  if (found.status === "missing") return { status: "missing", record: null };
  if (found.status === "corrupt") return { status: "corrupt", record: null, movedTo: found.movedTo };
  return { status: statusOf(found.value), record: isObject(found.value) ? found.value : null };
}

export function storeRecord({ atomic, path, previous, facts, readAt }) {
  const kept = isObject(previous) ? previous : {};
  const record = { ...kept, v: ON_DISK_VERSION, nodeId: facts.nodeId ?? null, fingerprint: facts.fingerprint, watched: facts.watched ?? {}, readAt };
  return atomic.writeKind(RECORD_KIND, path, record);
}
