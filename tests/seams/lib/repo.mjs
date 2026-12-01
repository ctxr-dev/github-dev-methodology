import { execFileSync } from "node:child_process";
import { tmpDir, writeFiles } from "./tmp.mjs";

const IDENTITY = ["-c", "user.name=Seams Test", "-c", "user.email=seams@example.test", "-c", "commit.gpgsign=false"];

export const gitIn = (cwd, ...args) => execFileSync("git", [...IDENTITY, ...args], { cwd, encoding: "utf8" }).trim();

export function commitAll(root, message) {
  gitIn(root, "add", "-A");
  gitIn(root, "commit", "-q", "-m", message);
  return gitIn(root, "rev-parse", "HEAD");
}

export function makeRepo(t, files) {
  const root = writeFiles(tmpDir(t, "seams-repo-"), files);
  gitIn(root, "init", "-q", "-b", "main");
  commitAll(root, "fixture");
  return root;
}
