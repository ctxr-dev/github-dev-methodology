import { relative, sep } from "node:path";

const GLOB_OR_TEMPLATE = /[*?{}[\]<>]/;
const GLOB_TAIL = /\/\*{1,2}$/;

export function normalizePrefix(raw) {
  const cleaned = String(raw).trim().replace(/^\.\//, "").replace(GLOB_TAIL, "").replace(/\/+$/, "");
  const segments = cleaned.split("/");
  const invalid = cleaned === ""
    || cleaned.startsWith("/")
    || segments.includes("..")
    || segments.includes(".")
    || GLOB_OR_TEMPLATE.test(cleaned);
  if (invalid) throw new Error(`prefix "${raw}" is not a plain repo-relative file or folder path`);
  return cleaned;
}

export function coversPath(prefix, path) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function overlapPath(a, b) {
  if (coversPath(a, b)) return b;
  if (coversPath(b, a)) return a;
  return null;
}

export function repoPath(root, file) {
  return relative(root, file).split(sep).join("/");
}
