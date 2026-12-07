import { RECORD_KIND, fingerprintFile } from "../merge/governance-record.mjs";

export function storedFingerprint(env, identity) {
  const stored = env.atomic.readKind(RECORD_KIND, fingerprintFile(env.home, identity));
  return stored.status === "ok" ? stored.value : null;
}

export async function carryFingerprint({ env, from, to, stored }) {
  if (stored === null) return false;
  const target = fingerprintFile(env.home, to);
  if (env.atomic.readKind(RECORD_KIND, target).status !== "missing") return false;
  await env.atomic.writeKind(RECORD_KIND, target, stored);
  env.atomic.removeKind(RECORD_KIND, fingerprintFile(env.home, from));
  return true;
}
