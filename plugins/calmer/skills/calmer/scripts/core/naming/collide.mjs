import { canonicalKey } from "../work-key.mjs";
import { NamingError } from "./errors.mjs";
import { MAX_BRANCH_BYTES, capBytes } from "./refname.mjs";

const LAST_SUFFIX = 99;

export function uniqueBranch(name, { key = null, existing = new Map() } = {}) {
  const ownKey = key === null ? null : canonicalKey(key);
  const taken = (candidate) => {
    if (!existing.has(candidate)) return false;
    const owner = existing.get(candidate);
    return ownKey === null || owner === null || owner === undefined || canonicalKey(owner) !== ownKey;
  };
  if (!taken(name)) return name;
  for (let number = 2; number <= LAST_SUFFIX; number += 1) {
    const suffix = `-${number}`;
    const candidate = `${capBytes(name, MAX_BRANCH_BYTES - suffix.length)}${suffix}`;
    if (!taken(candidate)) return candidate;
  }
  throw new NamingError("no-free-name", `every name from ${name}-2 to ${name}-${LAST_SUFFIX} is taken`);
}
