import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tempDir } from "./helpers.mjs";

const ISOLATED = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test" };

export const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", env: ISOLATED }).trim();

export function commitFile(cwd, name, content, message = `add ${name}`) {
  const full = join(cwd, name);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, content);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
  return git(cwd, "rev-parse", "HEAD");
}

export function makeRepo({ origin = true } = {}) {
  const work = tempDir("work");
  git(work, "init", "-q", "-b", "main");
  commitFile(work, "README.md", "hello\n", "first");
  const bare = tempDir("origin");
  if (origin) {
    git(bare, "init", "-q", "--bare", "-b", "main");
    git(work, "remote", "add", "origin", bare);
    git(work, "push", "-q", "origin", "main");
  }
  return { work, bare };
}

export function execFor(home) {
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(home, "state", "tool-paths"), JSON.stringify({ git: execFileSync("which", ["git"], { encoding: "utf8" }).trim() }));
  return createExec({ home, env: ISOLATED });
}

export function tagObject(cwd, name, target, type, message) {
  const body = `object ${target}\ntype ${type}\ntag ${name}\ntagger t <t@example.test> 1700000000 +0000\n\n${message}`;
  const id = execFileSync("git", ["hash-object", "-t", "tag", "-w", "--stdin"], { cwd, input: body, encoding: "utf8", env: ISOLATED }).trim();
  git(cwd, "update-ref", `refs/tags/${name}`, id);
  return id;
}
