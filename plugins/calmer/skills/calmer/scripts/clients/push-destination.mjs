import { createExec } from "../core/exec.mjs";
import { pushTargets } from "../core/authority/push-targets.mjs";
import { parseRemote } from "../core/identity.mjs";
import { createGit } from "../core/worktrees/git.mjs";
import { isBuilt } from "./call-target.mjs";
import { strictExec } from "./hook-git.mjs";

const TRANSPORTS = new Set(["push", "send-pack", "http-push"]);
const PUSH_SETTINGS = "^(branch\\..*\\.(pushremote|remote)|remote\\.pushdefault)$";
const REWRITE_SETTINGS = "^url\\..*\\.(pushinsteadof|insteadof)$";
const DEFAULT_REMOTE = "origin";
const NONE = Object.freeze({ identities: [], unresolved: false });
const UNRESOLVED = Object.freeze({ identities: [], unresolved: true });

const linesOf = (text) => (text ?? "").split("\n").filter((line) => line !== "");

function settingsOf(git, dir, pattern) {
  const settings = [];
  for (const line of linesOf(git.text(dir, ["config", "--get-regexp", pattern]))) {
    const space = line.indexOf(" ");
    if (space > 0) settings.push([line.slice(0, space), line.slice(space + 1).trim()]);
  }
  return settings;
}

function remoteOf(command) {
  if (command.verb === "subtree") {
    const { operands, readable } = pushTargets(command);
    return readable ? { word: { value: operands[0] } } : { unreadable: true };
  }
  if (!TRANSPORTS.has(command.verb)) return null;
  const word = command.operands[0];
  return word === undefined && command.verb !== "push" ? { unreadable: true } : { word };
}

function remoteOfBarePush(git, dir) {
  const settings = new Map(settingsOf(git, dir, PUSH_SETTINGS));
  const branch = git.text(dir, ["symbolic-ref", "--short", "-q", "HEAD"]);
  const ofBranch = (variable) => (branch ? settings.get(`branch.${branch}.${variable}`) : undefined);
  return ofBranch("pushremote") ?? settings.get("remote.pushdefault") ?? ofBranch("remote") ?? DEFAULT_REMOTE;
}

function rewrittenUrl(git, dir, url) {
  const rules = settingsOf(git, dir, REWRITE_SETTINGS).map(([key, matched]) => ({ matched, push: key.endsWith(".pushinsteadof"), replacement: key.slice("url.".length, key.lastIndexOf(".")) }));
  for (const push of [true, false]) {
    const matching = rules.filter((rule) => rule.push === push && rule.matched !== "" && url.startsWith(rule.matched));
    if (matching.length > 0) {
      const longest = matching.reduce((best, rule) => (rule.matched.length > best.matched.length ? rule : best));
      return `${longest.replacement}${url.slice(longest.matched.length)}`;
    }
  }
  return url;
}

function pushUrlsOf(git, dir, remote) {
  const name = remote.word === undefined ? remoteOfBarePush(git, dir) : remote.word.value;
  const addresses = git.text(dir, ["remote", "get-url", "--push", "--all", "--", name]);
  return addresses === null ? [rewrittenUrl(git, dir, name)] : linesOf(addresses);
}

export function pushDestinationsOf({ home, ports, dirs, command }) {
  const remote = remoteOf(command);
  if (remote === null) return NONE;
  if (remote.unreadable || (remote.word !== undefined && isBuilt(remote.word))) return UNRESOLVED;
  const git = createGit({ exec: strictExec(ports.exec ?? createExec({ home }), ports) });
  const found = new Map();
  for (const dir of dirs) {
    for (const identity of pushUrlsOf(git, dir, remote).map(parseRemote)) if (identity !== null) found.set(`${identity.host}/${identity.owner}/${identity.repo}`, identity);
  }
  return { identities: [...found.values()], unresolved: false };
}
