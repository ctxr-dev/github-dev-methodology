import { existsSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { parseRemote } from "../identity.mjs";

export function identityOf(url) {
  const found = parseRemote(url);
  return found === null ? null : `${found.host}/${found.owner}/${found.repo}`;
}

const lines = (stdout) => String(stdout ?? "").split("\n").map((line) => line.trim()).filter((line) => line !== "");

function realOrNull(path, realpath) {
  try {
    return realpath(path);
  } catch {
    return null;
  }
}

export function contributeFacts({ git, cwd, calmerHome, realpath = realpathSync, exists = existsSync, forkIdentities = () => new Set(), identify = identityOf }) {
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
        return [...pushUrls(), ...operands].map(identify).some((identity) => identity !== null && held.has(identity));
      },
    };
  };
}
