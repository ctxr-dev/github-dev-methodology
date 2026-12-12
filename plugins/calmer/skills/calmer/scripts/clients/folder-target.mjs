import { parseRemote } from "../core/identity.mjs";
import { createExec } from "../core/exec.mjs";
import { createGit } from "../core/worktrees/git.mjs";
import { strictExec } from "./hook-git.mjs";

const REMOTE_ROW = /^(\S+)\t(.*) \((fetch|push)\)$/;
const RESOLVED_ROW = /^remote\.(.+)\.gh-resolved (.*)$/;
const DEFAULT_HOST = "github.com";

const foldHost = (host) => (host === DEFAULT_HOST || host.endsWith(`.${DEFAULT_HOST}`) ? DEFAULT_HOST : host);

function identityOfUrl(url) {
  const parsed = parseRemote(url);
  return parsed === null ? null : { ...parsed, host: foldHost(parsed.host) };
}

function identityOfFullName(text) {
  const parts = text.toLowerCase().split("/");
  if (parts.length === 2) return parts.every((part) => part !== "") ? { host: DEFAULT_HOST, owner: parts[0], repo: parts[1] } : null;
  if (parts.length === 3) return parts.every((part) => part !== "") ? { host: foldHost(parts[0]), owner: parts[1], repo: parts[2] } : null;
  return null;
}

function remotesOf(text) {
  const remotes = new Map();
  for (const line of text.split("\n")) {
    const row = REMOTE_ROW.exec(line);
    if (row === null) continue;
    const [, name, url, kind] = row;
    const known = remotes.get(name) ?? {};
    remotes.set(name, { ...known, [kind]: url });
  }
  return remotes;
}

function resolvedOf(text) {
  const resolved = new Map();
  for (const line of text.split("\n")) {
    const row = RESOLVED_ROW.exec(line);
    if (row !== null) resolved.set(row[1], row[2].trim());
  }
  return resolved;
}

function unique(identities) {
  const seen = new Map();
  for (const identity of identities) if (identity !== null) seen.set(`${identity.host}/${identity.owner}/${identity.repo}`, identity);
  return [...seen.values()];
}

const identitiesOfRemote = (urls) => [identityOfUrl(urls?.fetch), identityOfUrl(urls?.push)];

const overrideOf = (name, value, remotes) => (value === "base" ? identitiesOfRemote(remotes.get(name)) : [identityOfFullName(value)]);

export function repositoriesOfFolder({ home, ports, dir }) {
  const git = createGit({ exec: strictExec(ports.exec ?? createExec({ home }), ports) });
  const listed = git.text(dir, ["remote", "-v"]);
  if (listed === null) return [];
  const remotes = remotesOf(listed);
  const resolved = resolvedOf(git.text(dir, ["config", "--get-regexp", "^remote\\..*\\.gh-resolved$"]) ?? "");
  const overrides = unique([...resolved].filter(([, value]) => value !== "other").flatMap(([name, value]) => overrideOf(name, value, remotes)));
  if (overrides.length > 0) return overrides;
  return unique([...remotes.values()].flatMap(identitiesOfRemote));
}
