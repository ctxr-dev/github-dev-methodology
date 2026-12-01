import { accessSync, constants, statSync } from "node:fs";
import { resolve } from "node:path";

const REASONS = Object.freeze({ ENOENT: "it does not exist", EACCES: "permission denied", EPERM: "permission denied" });

export function briefFileProblem(path) {
  try {
    if (!statSync(path).isFile()) return `calmer: the brief file ${path} cannot be read: it is not a regular file`;
    accessSync(path, constants.R_OK);
    return null;
  } catch (error) {
    return `calmer: the brief file ${path} cannot be read: ${REASONS[error?.code] ?? "it could not be opened"}`;
  }
}

export function briefFileOf(raw, cwd) {
  if (raw === undefined) return { path: null };
  const path = resolve(cwd, raw);
  const problem = briefFileProblem(path);
  return problem === null ? { path } : { problem };
}
