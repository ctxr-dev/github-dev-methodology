import { resolveGlobalOnly } from "../registry/resolve.mjs";

export const LOCK_KEYS = Object.freeze(["permissions.merge", "permissions.auto_merge", "permissions.push", "permissions.pr"]);
const ANSWERS = Object.freeze(["ask", "scoped", "never"]);

export const isActive = (repoLayer) => repoLayer?.active === true;

export function unsetRepoLock(globalLayer, key) {
  if (!LOCK_KEYS.includes(key)) throw new Error(`calmer: ${key} is not a lock that reaches a repository that is not set up`);
  const result = resolveGlobalOnly(globalLayer, new Map(), key);
  if (result.source !== "global" || !ANSWERS.includes(result.value)) return { enforced: false };
  return { enforced: true, value: result.value === "scoped" ? "ask" : result.value };
}
