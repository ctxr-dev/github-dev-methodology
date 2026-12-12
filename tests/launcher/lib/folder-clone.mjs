import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { git } from "../../worktrees/lib/env.mjs";

export function cloneOf(t, remotes, { worktree = false, resolved = {} } = {}) {
  const dir = join(tmpDir(t, "folder-"), "clone");
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "trunk");
  git(dir, "commit", "-q", "--allow-empty", "-m", "base");
  for (const [name, url] of Object.entries(remotes)) git(dir, "remote", "add", name, url);
  for (const [name, value] of Object.entries(resolved)) git(dir, "config", `remote.${name}.gh-resolved`, value);
  if (!worktree) return dir;
  const linked = join(tmpDir(t, "linked-"), "fix-x");
  git(dir, "worktree", "add", "-q", "-b", "fix/x", linked);
  return linked;
}
