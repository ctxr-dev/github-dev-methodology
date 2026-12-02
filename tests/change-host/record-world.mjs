import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { fingerprintFile, storeRecord } from "../../plugins/calmer/skills/calmer/scripts/core/merge/governance-record.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { IDENTITY } from "./transport-stub.mjs";

export { IDENTITY };
export const NODE_ID = "R_kgDOAbCdEf";
export const DIGEST = "0123456789abcdef".repeat(4);
export const OTHER_DIGEST = "fedcba9876543210".repeat(4);
export const READ_AT = "2026-12-01T10:00:00.000Z";
export const LATER = "2026-12-02T10:00:00.000Z";

export const WATCHED = Object.freeze({ mergeMethods: ["merge", "squash"], deleteBranchOnMerge: false, autoMerge: true, requiredChecks: ["build", "lint"], issueTypes: ["Bug", "Task"], lockedLabels: [] });

export const FACTS = Object.freeze({ branch: "main", mergeMethods: ["squash", "merge"], autoMerge: true, deleteBranchOnMerge: false, requiredApprovals: 2, requiredChecks: ["build", "lint"], bypass: ["never"], queue: "available", nodeId: NODE_ID, watched: WATCHED, fingerprint: DIGEST });

export const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });

const made = [];
export function tmpHome() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "calmer-gov-world-")));
  made.push(dir);
  return dir;
}
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

export const readerOf = (facts = {}, calls = []) => ({ read: async (...args) => { calls.push(args); return { ...FACTS, ...facts }; } });
export const failingReader = (message = "HTTP 403: forbidden") => ({ read: async () => { throw new Error(message); } });

export const recordPath = (home, identity = IDENTITY) => fingerprintFile(home, identity);
export const bytesOf = (path) => readFileSync(path, "utf8");
export const parsedOf = (path) => JSON.parse(bytesOf(path));

export function put(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export async function storedRecord(home, patch = {}, identity = IDENTITY) {
  const path = recordPath(home, identity);
  await storeRecord({ atomic, path, previous: null, facts: { ...FACTS, ...patch }, readAt: READ_AT });
  return path;
}

export function layerOf(home, identity, { config = true } = {}) {
  const dir = dirname(recordPath(home, identity));
  mkdirSync(dir, { recursive: true });
  if (config) writeFileSync(join(dir, "config.json"), `${JSON.stringify({ v: 2, scope: `repo:${identity.host}/${identity.owner}/${identity.repo}`, active: true, set: {} })}\n`);
  return dir;
}

export const portsOf = (home, governance, extra = {}) => ({ governance, home, identity: IDENTITY, atomic, now: Date.parse(LATER), ...extra });

export const lineOf = (lines, id) => lines.find((entry) => entry.id === id);
export const shown = (digest) => digest.slice(0, 12);
