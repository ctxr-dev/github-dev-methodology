import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { onCleanup } from "./cleanup.mjs";
import { childEnv } from "./env.mjs";

const NOT_COPIED = new Set([".git", "node_modules"]);
const IDENTITY = ["-c", "user.name=mutation", "-c", "user.email=mutation@example.invalid", "-c", "commit.gpgsign=false", "-c", "gc.auto=0", "-c", "maintenance.auto=false"];
const NO_USER_CONFIG = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" };

function git(dir, args, input) {
  const env = { ...childEnv(process.env), ...NO_USER_CONFIG, HOME: dir };
  const result = spawnSync("git", [...IDENTITY, ...args], { cwd: dir, env, input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`git ${args[0]} failed in ${dir}: ${result.error?.message ?? result.stderr.trim()}`);
  return result.stdout;
}

const segmentsOf = (path) => path.split("/");
const copied = (path) => !segmentsOf(path).some((segment) => NOT_COPIED.has(segment));

function walk(root, base = "") {
  const found = [];
  for (const entry of readdirSync(join(root, base), { withFileTypes: true })) {
    const path = base === "" ? entry.name : `${base}/${entry.name}`;
    if (NOT_COPIED.has(entry.name)) continue;
    if (entry.isDirectory()) found.push(...walk(root, path));
    else found.push(path);
  }
  return found;
}

function listFiles(root) {
  const names = existsSync(join(root, ".git"))
    ? git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter(Boolean)
    : walk(root);
  return [...new Set(names)].filter((path) => copied(path) && existsSync(join(root, path))).sort();
}

function copyFiles(root, paths, dir) {
  for (const path of paths) {
    if (lstatSync(join(root, path)).isSymbolicLink()) throw new Error(`${path} is a symlink, and a snapshot does not follow it`);
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    copyFileSync(join(root, path), join(dir, path));
  }
}

function workFolder(prefix) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const remove = () => rmSync(dir, { recursive: true, force: true });
  const forget = onCleanup(remove);
  return { dir, cleanup: () => {
    forget();
    remove();
  } };
}

export function snapshotTree(root) {
  if (!existsSync(root)) throw new Error(`the tree ${root} does not exist`);
  const paths = listFiles(root);
  if (paths.length === 0) throw new Error(`the tree ${root} holds no file to mutate`);
  const { dir, cleanup } = workFolder("mutation-snapshot-");
  try {
    copyFiles(root, paths, dir);
    git(dir, ["init", "-q"]);
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "snapshot"]);
  } catch (error) {
    cleanup();
    throw error;
  }
  return { dir, cleanup };
}

export function branchTree(snapshotDir) {
  const { dir, cleanup } = workFolder("mutation-branch-");
  try {
    cpSync(snapshotDir, dir, { recursive: true });
  } catch (error) {
    cleanup();
    throw error;
  }
  return { dir, cleanup };
}
