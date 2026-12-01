import { defaultRefOf } from "../worktrees/git.mjs";

export const MAX_UNTRACKED = 200;
const RECORD = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/;
const FIRST_COUNT = /^(\d+|-)\t/;

export function parseNumstat(output) {
  return output.split("\0").filter(Boolean).map((record) => RECORD.exec(record)).filter(Boolean).map((found) => ({ path: found[3], additions: found[1] === "-" ? 0 : Number(found[1]), deletions: found[2] === "-" ? 0 : Number(found[2]) }));
}

export function untrackedLines(git, root, path) {
  const found = git.run(root, ["diff", "--no-index", "--numstat", "-z", "--", "/dev/null", path]);
  const count = FIRST_COUNT.exec(found.stdout ?? "");
  return count === null || count[1] === "-" ? 0 : Number(count[1]);
}

export function workingDiff({ git, cwd }) {
  const root = git.text(cwd, ["rev-parse", "--show-toplevel"]);
  if (root === null) return null;
  const defaultRef = defaultRefOf(git, root);
  const base = (defaultRef === null ? null : git.text(root, ["merge-base", "HEAD", defaultRef])) ?? "HEAD";
  const tracked = git.run(root, ["diff", "--numstat", "--no-renames", "-z", base, "--"]);
  if (tracked.status !== 0) return null;
  const listed = git.run(root, ["ls-files", "--others", "--exclude-standard", "-z"]);
  const paths = listed.status === 0 ? listed.stdout.split("\0").filter(Boolean) : [];
  const untracked = paths.slice(0, MAX_UNTRACKED).map((path) => ({ path, additions: untrackedLines(git, root, path), deletions: 0 }));
  return Object.freeze({ files: [...parseNumstat(tracked.stdout), ...untracked], complete: paths.length <= MAX_UNTRACKED });
}
