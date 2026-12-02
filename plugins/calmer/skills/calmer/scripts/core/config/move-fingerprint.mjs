import { dirname, join } from "node:path";
import { layerPath } from "./layers.mjs";

const FINGERPRINT_KIND = "change-host-fingerprint";

const fileOf = (home, identity) => join(dirname(layerPath(home, "repo", identity)), "fingerprint.json");

export function storedFingerprint(env, identity) {
  const stored = env.atomic.readKind(FINGERPRINT_KIND, fileOf(env.home, identity));
  return stored.status === "ok" ? stored.value : null;
}

export async function carryFingerprint({ env, from, to, stored }) {
  if (stored === null) return false;
  const target = fileOf(env.home, to);
  if (env.atomic.readKind(FINGERPRINT_KIND, target).status !== "missing") return false;
  await env.atomic.writeKind(FINGERPRINT_KIND, target, stored);
  env.atomic.removeKind(FINGERPRINT_KIND, fileOf(env.home, from));
  return true;
}
