import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { RECORD_KIND, fingerprintFile } from "../merge/governance-record.mjs";

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value) && value.v === ON_DISK_VERSION;

export function fingerprintToCarry(env, from, to) {
  const source = env.atomic.readKind(RECORD_KIND, fingerprintFile(env.home, from));
  const target = env.atomic.readKind(RECORD_KIND, fingerprintFile(env.home, to));
  return source.status === "ok" && isRecord(source.value) && target.status === "missing";
}

export function carryFingerprint({ env, from, to, carry }) {
  if (!carry) return false;
  const source = fingerprintFile(env.home, from);
  const copied = env.atomic.copyFileKind(RECORD_KIND, source, fingerprintFile(env.home, to));
  if (copied.status !== "copied") return false;
  env.atomic.removeKind(RECORD_KIND, source);
  return true;
}
