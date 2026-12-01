import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const SCP_FORM = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.+)$/;
const GIT_WORD = /^GIT_/;

export function identityOf(url) {
  const text = String(url ?? "").trim();
  let host;
  let path;
  if (SCHEME.test(text)) {
    try {
      ({ hostname: host, pathname: path } = new URL(text));
    } catch {
      return null;
    }
  } else {
    const found = SCP_FORM.exec(text);
    if (found === null) return null;
    [, host, path] = found;
  }
  const parts = path.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "").split("/");
  if (parts.length !== 2 || parts.some((part) => part === "")) return null;
  return `${host}/${parts.join("/")}`.toLowerCase();
}

export function spawnGit(args, cwd) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !GIT_WORD.test(name)));
  const done = spawnSync("git", args, { cwd, encoding: "utf8", env });
  return { status: done.status, stdout: done.stdout ?? "" };
}

const lines = (stdout) => String(stdout ?? "").split("\n").map((line) => line.trim()).filter((line) => line !== "");

function realOrNull(path, realpath) {
  try {
    return realpath(path);
  } catch {
    return null;
  }
}

export function contributeFacts({ git = spawnGit, cwd, calmerHome, realpath = realpathSync, exists = existsSync, forkIdentities = () => new Set() }) {
  const clonesRoot = join(calmerHome, "clones");
  return (dirs = []) => {
    const where = dirs.reduce((base, dir) => resolve(base, dir), cwd);
    const answer = (args) => {
      const done = git(args, where);
      return done.status === 0 ? lines(done.stdout) : [];
    };
    const inClones = (path) => {
      const root = realOrNull(clonesRoot, realpath);
      const real = realOrNull(path, realpath);
      return root !== null && real !== null && real.startsWith(root + sep);
    };
    const common = answer(["rev-parse", "--path-format=absolute", "--git-common-dir"])[0];
    const pushUrls = () => answer(["remote"]).flatMap((name) => answer(["remote", "get-url", "--push", "--all", name]));
    return {
      anyClone: exists(clonesRoot),
      managedClone: common !== undefined && inClones(resolve(where, common)),
      targetsFork: (operands) => {
        const held = forkIdentities();
        return [...pushUrls(), ...operands].map(identityOf).some((identity) => identity !== null && held.has(identity));
      },
    };
  };
}
