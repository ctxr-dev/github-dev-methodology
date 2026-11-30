import { spawnSync } from "node:child_process";
import { GateError } from "./errors.mjs";

const MAX_BUFFER = 512 * 1024 * 1024;

export function git(cwd, args, { input, allowFailure = false, encoding = "utf8", env } = {}) {
  const result = spawnSync("git", args, { cwd, input, encoding, maxBuffer: MAX_BUFFER, env });
  if (result.error) throw new GateError(`git could not run: ${result.error.message}`);
  if (result.status !== 0 && !allowFailure) {
    throw new GateError(`git ${args.join(" ")} failed: ${String(result.stderr).trim()}`);
  }
  return result;
}

export function gitText(cwd, args, options) {
  return git(cwd, args, options).stdout.trim();
}

export function repoRoot(cwd) {
  return gitText(cwd, ["rev-parse", "--show-toplevel"]);
}

export function resolveCommit(cwd, ref) {
  return gitText(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
}

export function hasObject(cwd, ref) {
  return git(cwd, ["cat-file", "-e", `${ref}^{commit}`], { allowFailure: true }).status === 0;
}

export function isAncestor(cwd, ancestor, descendant) {
  return git(cwd, ["merge-base", "--is-ancestor", ancestor, descendant], { allowFailure: true }).status === 0;
}

export function showFile(cwd, commit, path) {
  const result = git(cwd, ["show", `${commit}:${path}`], { allowFailure: true });
  return result.status === 0 ? result.stdout : null;
}

export function dirtyPaths(cwd) {
  const { stdout } = git(cwd, ["status", "--porcelain", "-z", "--untracked-files=all"]);
  const tokens = stdout.split("\0").filter(Boolean);
  const paths = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const status = tokens[index].slice(0, 2);
    paths.push(tokens[index].slice(3));
    if (/[RC]/.test(status)) paths.push(tokens[++index]);
  }
  return paths.filter((path) => path !== "evidence" && !path.startsWith("evidence/"));
}
