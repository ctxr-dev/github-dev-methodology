import { closeSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { defaultRefOf } from "../worktrees/git.mjs";

const MAX_UNTRACKED = 200;
const CHUNK = 64 * 1024;
const RECORD = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/;

export function parseNumstat(output) {
  return output.split("\0").filter(Boolean).map((record) => RECORD.exec(record)).filter(Boolean).map((found) => ({ path: found[3], additions: found[1] === "-" ? 0 : Number(found[1]), deletions: found[2] === "-" ? 0 : Number(found[2]) }));
}

export function countLines(path) {
  const buffer = Buffer.alloc(CHUNK);
  const handle = openSync(path, "r");
  let lines = 0;
  let last = 10;
  let first = true;
  try {
    for (let read = readSync(handle, buffer, 0, CHUNK, null); read > 0; read = readSync(handle, buffer, 0, CHUNK, null)) {
      const chunk = buffer.subarray(0, read);
      if (first && chunk.includes(0)) return 0;
      first = false;
      for (const byte of chunk) if (byte === 10) lines += 1;
      last = chunk[read - 1];
    }
  } finally {
    closeSync(handle);
  }
  return last === 10 ? lines : lines + 1;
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
  const untracked = paths.slice(0, MAX_UNTRACKED).map((path) => ({ path, additions: countLines(join(root, path)), deletions: 0 }));
  return Object.freeze({ files: [...parseNumstat(tracked.stdout), ...untracked], complete: paths.length <= MAX_UNTRACKED });
}
