export const DEFAULT_KEY_PATTERN = "[A-Z][A-Z0-9]+-\\d+|#?\\d+";

const anchored = (pattern) => new RegExp(`^(?:${pattern})$`, "i");
const inside = (pattern) => new RegExp(`(?<![A-Za-z0-9#])(?:${pattern})(?![A-Za-z0-9])`);

export function canonicalKey(raw) {
  const text = String(raw).trim().replace(/^#/, "");
  return /^\d+$/.test(text) ? text : text.toUpperCase();
}

const kindOf = (key) => (/^\d+$/.test(key) ? "number" : "key");

export function parseKey(raw, pattern = DEFAULT_KEY_PATTERN) {
  const text = String(raw).trim();
  if (!anchored(pattern).test(text)) return null;
  const key = canonicalKey(text);
  return { key, kind: kindOf(key), source: "input" };
}

export function keyFromBranch(branch, pattern = DEFAULT_KEY_PATTERN) {
  const found = inside(pattern).exec(String(branch));
  if (found === null) return null;
  const key = canonicalKey(found[0]);
  return { key, kind: kindOf(key), source: "branch name", hint: true };
}

export function leaseIdentity(repoId, raw) {
  const key = canonicalKey(raw);
  return { repo: repoId, key, id: `${repoId}/${key}` };
}
