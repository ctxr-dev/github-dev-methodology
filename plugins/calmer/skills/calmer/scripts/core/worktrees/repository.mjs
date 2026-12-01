import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { identityOf, repoId } from "../identity.mjs";

const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

export function resolveRepository({ git, cwd }) {
  if (git.text(cwd, ["rev-parse", "--is-inside-git-dir"]) !== "false" || git.text(cwd, ["rev-parse", "--is-inside-work-tree"]) !== "true") return null;
  const lines = (git.text(cwd, ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir"]) ?? "").split("\n");
  if (lines.length !== 3) return null;
  const [root, gitDir, commonDir] = lines.map(real);
  const originUrl = git.text(cwd, ["config", "--file", join(commonDir, "config"), "--get", "remote.origin.url"]);
  const identity = identityOf({ root: commonDir, originUrl });
  const isMain = gitDir === commonDir;
  const perWorktree = git.text(cwd, ["config", "--file", join(commonDir, "config"), "--type=bool", "--get", "extensions.worktreeConfig"]) === "true";
  const worktreeOrigin = perWorktree ? git.text(cwd, ["config", "--worktree", "--get", "remote.origin.url"]) : null;
  const mainRoot = commonDir.endsWith(`${"/"}.git`) ? dirname(commonDir) : root;
  return Object.freeze({
    root, gitDir, commonDir, isMain, mainRoot, originUrl, identity, id: repoId(identity),
    worktreeOriginDiffers: worktreeOrigin !== null && worktreeOrigin !== originUrl,
  });
}

export function resolveFromPayload({ git, payload }) {
  const cwd = payload?.cwd ?? (payload?.tool_input?.file_path ? dirname(payload.tool_input.file_path) : null);
  return cwd === null ? null : resolveRepository({ git, cwd });
}

export const rootCommitOf = (git, cwd) => (git.text(cwd, ["rev-list", "--max-parents=0", "HEAD"]) ?? "").split("\n")[0] || null;

export function leaseForPath(heads, { path, commonDir }) {
  return heads.find((head) => head !== null && real(head.path) === real(path) && real(head.common_dir) === real(commonDir)) ?? null;
}

export { real };
