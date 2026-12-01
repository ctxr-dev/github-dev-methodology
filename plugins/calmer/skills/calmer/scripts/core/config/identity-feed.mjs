import { basename, dirname, resolve } from "node:path";
import { identityOf } from "../identity.mjs";

function git(exec, cwd, args) {
  const result = exec.run("git", args, { cwd });
  return result.status === 0 ? String(result.stdout).trim() : null;
}

export function githubFeatures(identity, hosts) {
  return identity.host !== "local" && hosts.includes(identity.host);
}

export function identityFeed({ exec, cwd }) {
  const top = git(exec, cwd, ["rev-parse", "--show-toplevel"]);
  if (top === null || top === "") return null;
  const common = git(exec, cwd, ["rev-parse", "--git-common-dir"]);
  const commonDir = common === null || common === "" ? null : resolve(cwd, common);
  const mainRoot = commonDir !== null && basename(commonDir) === ".git" ? dirname(commonDir) : top;
  const originUrl = git(exec, cwd, ["config", "--get", "remote.origin.url"]) ?? "";
  return { root: top, identity: identityOf({ root: mainRoot, originUrl }) };
}
