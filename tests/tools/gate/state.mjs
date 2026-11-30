import { existsSync, readFileSync } from "node:fs";
import { userInfo } from "node:os";
import { isAbsolute, join } from "node:path";
import { GateError } from "./errors.mjs";
import { git } from "./git.mjs";

const SENTINEL = ".calmer.configured";
const ORIGIN_FORMS = [
  /^https?:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/,
  /^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/,
  /^(?:[^@/]+@)?([^/:]+):([^/]+)\/([^/]+?)(?:\.git)?$/,
];

export function accountHome(env = process.env) {
  const named = env.GATE_ACCOUNT_HOME;
  if (named === undefined) return userInfo().homedir;
  if (!isAbsolute(named)) throw new GateError("GATE_ACCOUNT_HOME must be an absolute folder");
  return named;
}

export function calmerHome(account) {
  const sentinel = join(account, SENTINEL);
  if (!existsSync(sentinel)) return join(account, ".calmer");
  const named = readFileSync(sentinel, "utf8").split("\n")[0].trim();
  if (!isAbsolute(named)) throw new GateError(`${sentinel} does not name an absolute folder`);
  return named;
}

export function parseOrigin(url) {
  for (const form of ORIGIN_FORMS) {
    const match = form.exec(url.trim());
    if (match) return { host: match[1].toLowerCase(), owner: match[2], repo: match[3] };
  }
  return null;
}

export function originIdentity(cwd) {
  const url = git(cwd, ["config", "--get", "remote.origin.url"], { allowFailure: true }).stdout.trim();
  const identity = url === "" ? null : parseOrigin(url);
  if (!identity) throw new GateError("the gate keeps its evidence per repository and needs an origin remote that names <host>/<owner>/<repo>");
  return identity;
}

export function repoStateDir(cwd, account) {
  const { host, owner, repo } = originIdentity(cwd);
  return join(calmerHome(account), "repos", host, owner, repo);
}
