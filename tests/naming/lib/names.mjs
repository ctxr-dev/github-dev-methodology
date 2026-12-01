import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

export const ALL = Object.freeze({ key: "ABC-123", type: "feat", scope: "auth", title: "Handle empty password at login", repo: "shop", user: "dana" });

export function without(...names) {
  const copy = { ...ALL };
  for (const name of names) delete copy[name];
  return copy;
}

export function failure(action) {
  try {
    action();
  } catch (error) {
    return error;
  }
  return assert.fail("the call did not throw");
}

export const ALLOWED_BRANCH = /^[A-Za-z0-9._/-]+$/u;

export function realGit(tool, args) {
  const result = spawnSync(tool, args, { encoding: "utf8", cwd: tmpdir() });
  return { status: result.status, signal: result.signal, stdout: result.stdout ?? "", stderr: result.stderr ?? "", error: result.error ?? null };
}
