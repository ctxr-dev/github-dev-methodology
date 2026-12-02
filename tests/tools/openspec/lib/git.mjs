import { execFileSync } from "node:child_process";

const MAX_BUFFER = 256 * 1024 * 1024;

export function git(root, args) {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    throw new Error(`git ${args.join(" ")} failed: ${String(error.stderr || error.message).trim()}`);
  }
}

export function fileAt(root, ref, path) {
  const listed = git(root, ["ls-tree", "--name-only", ref, "--", path]).trim();
  return listed === "" ? undefined : git(root, ["show", `${ref}:${path}`]);
}

export function filesUnder(root, ref, folder) {
  return git(root, ["ls-tree", "-r", "--name-only", "-z", ref, "--", folder]).split("\0").filter(Boolean);
}

export function changedPaths(root, base, head = "HEAD") {
  return git(root, ["diff", "--name-only", "-z", "--no-renames", `${base}...${head}`]).split("\0").filter(Boolean);
}

export function currentBranch(root) {
  return git(root, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
}
