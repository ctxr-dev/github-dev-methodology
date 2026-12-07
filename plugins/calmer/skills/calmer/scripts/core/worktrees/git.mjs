export const HOOKLESS = Object.freeze(["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "status.showUntrackedFiles=normal"]);

export function createGit({ exec }) {
  const run = (cwd, args, options = {}) => exec.run("git", [...HOOKLESS, ...args], { cwd, ...options });
  const text = (cwd, args) => {
    const result = run(cwd, args);
    return result.status === 0 ? result.stdout.trim() : null;
  };
  const ok = (cwd, args) => run(cwd, args).status === 0;
  return Object.freeze({ run, text, ok });
}

export function parseWorktreeList(porcelain) {
  return porcelain.split(/\n\n+/).map((block) => block.trim()).filter(Boolean).map((block) => {
    const item = { path: null, head: null, branch: null, detached: false, bare: false, locked: false, lockReason: null, prunable: false };
    for (const line of block.split("\n")) {
      const [word, ...rest] = line.split(" ");
      const value = rest.join(" ");
      if (word === "worktree") item.path = value;
      else if (word === "HEAD") item.head = value;
      else if (word === "branch") item.branch = value.replace(/^refs\/heads\//, "");
      else if (word === "detached") item.detached = true;
      else if (word === "bare") item.bare = true;
      else if (word === "locked") Object.assign(item, { locked: true, lockReason: value === "" ? null : value });
      else if (word === "prunable") item.prunable = true;
    }
    return item;
  });
}

export function listWorktrees(git, cwd) {
  const result = git.run(cwd, ["worktree", "list", "--porcelain"]);
  return result.status === 0 ? parseWorktreeList(result.stdout) : [];
}

export const defaultRefOf = (git, cwd) => {
  const head = git.text(cwd, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (head !== null) return head;
  return ["origin/main", "origin/master"].find((ref) => git.ok(cwd, ["rev-parse", "--verify", "--quiet", ref])) ?? null;
};
