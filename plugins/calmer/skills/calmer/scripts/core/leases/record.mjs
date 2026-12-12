import { isAbsolute } from "node:path";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { currentMasker } from "../output.mjs";

export const STATES = Object.freeze(["creating", "held", "pruning", "released"]);
export const LEASE_CLIENTS = Object.freeze(["claude", "codex", "omp", "unknown"]);
export const BASE_FIELDS = Object.freeze(["v", "key", "branch", "path", "common_dir", "epoch", "state", "client", "session_id", "created_at"]);
export const CREATOR_FIELDS = Object.freeze(["creator_pid", "creator_start"]);
export const CREATOR_STATES = Object.freeze(["creating", "pruning"]);
const EPOCH_FILE = /^([1-9]\d{0,8})\.json$/;
const TOKEN_FIELDS = Object.freeze(["key", "branch", "path", "common_dir", "client", "session_id", "creator_start"]);

export class LeaseError extends Error {
  constructor(message, exit = 1) {
    super(`calmer: ${message}`);
    this.name = "LeaseError";
    this.exit = exit;
  }
}

export const epochFileName = (epoch) => `${epoch}.json`;

export function epochOfFileName(name) {
  const found = EPOCH_FILE.exec(name);
  return found === null ? null : Number(found[1]);
}

const isText = (value) => typeof value === "string" && value !== "" && !/[\0\r\n]/.test(value);
const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));

function fieldProblems(record) {
  const problems = [];
  if (record.v !== ON_DISK_VERSION) problems.push(`v must be ${ON_DISK_VERSION}`);
  if (!isText(record.key)) problems.push("key must be a non-empty single line");
  if (record.branch !== null && !isText(record.branch)) problems.push("branch must be a name or null");
  if (!isText(record.path) || !isAbsolute(record.path)) problems.push("path must be absolute");
  if (!isText(record.common_dir) || !isAbsolute(record.common_dir)) problems.push("common_dir must be absolute");
  if (!Number.isInteger(record.epoch) || record.epoch < 1) problems.push("epoch must be a positive integer");
  if (!STATES.includes(record.state)) problems.push(`state must be one of ${STATES.join(", ")}`);
  if (!LEASE_CLIENTS.includes(record.client)) problems.push(`client must be one of ${LEASE_CLIENTS.join(", ")}`);
  if (!isText(record.session_id)) problems.push("session_id must be a non-empty single line");
  if (!isTime(record.created_at)) problems.push("created_at must be a timestamp");
  if (CREATOR_STATES.includes(record.state)) {
    if (!Number.isInteger(record.creator_pid) || record.creator_pid < 1) problems.push("creator_pid must be a positive integer");
    if (!isText(record.creator_start)) problems.push("creator_start must be a non-empty single line");
  }
  return problems;
}

export function checkRecord(record, { epoch } = {}) {
  if (typeof record !== "object" || record === null || Array.isArray(record)) return ["a lease record must be an object"];
  const withCreator = CREATOR_STATES.includes(record.state);
  const allowed = new Set([...BASE_FIELDS, ...(withCreator ? CREATOR_FIELDS : [])]);
  const wanted = withCreator ? [...BASE_FIELDS, ...CREATOR_FIELDS] : BASE_FIELDS;
  const problems = [
    ...wanted.filter((name) => !(name in record)).map((name) => `${name} is missing`),
    ...Object.keys(record).filter((name) => !allowed.has(name)).map((name) => `${name} is not a field of a ${record.state} record`),
  ];
  if (problems.length > 0) return problems;
  const found = fieldProblems(record);
  if (epoch !== undefined && record.epoch !== epoch) found.push(`epoch ${record.epoch} does not match the file name ${epoch}`);
  return found;
}

export async function refuseTokenShaped(record, masker = currentMasker()) {
  for (const name of TOKEN_FIELDS) {
    if (typeof record[name] !== "string") continue;
    const { hits } = await masker.scan(record[name], { profile: "block" });
    if (hits.length > 0) throw new LeaseError(`the field "${name}" holds a token-shaped value, so no lease record is written`);
  }
}

export function newRecord({ key, branch, path, commonDir, epoch, state, client, sessionId, now, creator }) {
  const base = { v: ON_DISK_VERSION, key, branch, path, common_dir: commonDir, epoch, state, client, session_id: sessionId, created_at: new Date(now).toISOString() };
  return CREATOR_STATES.includes(state) ? { ...base, creator_pid: creator.pid, creator_start: creator.start } : base;
}

export const encodeRecord = (record) => Buffer.from(`${JSON.stringify(record, null, 2)}\n`);
