import { createFsAtomic, loadSinks, ON_DISK_VERSION } from "../core/fs-atomic.mjs";
import { stateFile } from "../core/paths.mjs";
import { join } from "node:path";
import { ASSETS_DIR } from "../core/config/context.mjs";

export const PROOF_KIND = "deny-proved";
export const IGNORED_KIND = "deny-ignored";

const secrets = () => import("../core/secrets/index.mjs");
const lazyMasker = Object.freeze({
  mask: async (text, options) => (await secrets()).mask(text, options),
  scan: async (text, options) => (await secrets()).scan(text, options),
});

let sharedAtomic;
export const sharedAtomicOf = () => (sharedAtomic ??= createFsAtomic({ sinks: loadSinks(join(ASSETS_DIR, "sinks")), masker: lazyMasker }));

export function isBareCall(text, word, script) {
  if (typeof text !== "string") return false;
  const trimmed = text.trim();
  return trimmed === `calmer ${word}` || (typeof script === "string" && script !== "" && trimmed === `node ${script} ${word}`);
}

const fileOf = (home, kind, client) => stateFile(home, `${kind}.${client}`);

export async function recordProof({ home, client, version, call, atomic = sharedAtomicOf() }) {
  if (home === null) return false;
  await atomic.writeKind(PROOF_KIND, fileOf(home, PROOF_KIND, client), { v: ON_DISK_VERSION, version: version ?? "unknown", call: String(call ?? "") });
  return true;
}

export function readProof({ home, client, atomic = sharedAtomicOf() }) {
  if (home === null) return null;
  const read = atomic.readKind(PROOF_KIND, fileOf(home, PROOF_KIND, client));
  return read.status === "ok" ? read.value : null;
}

export async function noteIgnoredProbe({ home, client, callId, atomic = sharedAtomicOf() }) {
  const proof = readProof({ home, client, atomic });
  if (proof === null || callId === undefined || callId === null || proof.call !== String(callId)) return false;
  await atomic.writeKind(IGNORED_KIND, fileOf(home, IGNORED_KIND, client), { v: ON_DISK_VERSION, version: proof.version, call: proof.call });
  atomic.removeKind(PROOF_KIND, fileOf(home, PROOF_KIND, client));
  return true;
}
