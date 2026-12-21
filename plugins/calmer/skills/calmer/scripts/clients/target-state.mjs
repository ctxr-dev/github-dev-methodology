import { resolve as resolvePath } from "node:path";
import { canonicalHost, decodedSegments, isUpstream } from "../core/identity.mjs";
import { UPSTREAM_TARGET } from "../core/ports.mjs";
import { ExecRefused } from "../core/exec.mjs";
import { repositoriesOfFolder } from "./folder-target.mjs";
import { redirectsOf } from "./call-target.mjs";
import { pushDestinationsOf } from "./push-destination.mjs";
import { defaultState, identityOfDir, resolveState } from "./state.mjs";

const DEFAULT_HOST = "github.com";
const REPO_TEXT = /^(?:([a-z0-9][a-z0-9.-]*)\/)?([\w.-]+)\/([\w.-]+)$/i;
const URL_TEXT = /^https?:\/\/([^/\s]+)(\/[^?#\s]*)/i;
const REST_TEXT = /^(?:https?:\/\/[^/\s]+)?\/?repos\/([^/\s]+)\/([^/\s]+)/i;
const IS_URL = /^https?:\/\//i;
const SERVER_HOST = /^https?:\/\/(?:[^/?#@]*@)?([^/?#]*)/i;
const HOST_TEXT = /^[a-z0-9][a-z0-9.-]*(?::\d+)?$/i;
const TENANCY_HOST = /(?:^|\.)([^.]+\.ghe\.com)$/;

const identityFrom = (host, owner, repo) => ({ host: canonicalHost(host) ?? host.toLowerCase(), owner: owner.toLowerCase(), repo: repo.toLowerCase().replace(/\.git$/, "") });

function repoNamed(text, fallbackHost) {
  const found = REPO_TEXT.exec(text);
  const host = found === null ? null : found[1] ?? fallbackHost;
  return host === null ? null : identityFrom(host, found[2], found[3]);
}

function urlNamed(text) {
  const found = URL_TEXT.exec(text);
  const segments = found === null ? null : decodedSegments(found[2]);
  return segments === null || segments.length < 2 ? null : identityFrom(found[1], segments[0], segments[1]);
}

function instanceHost(text) {
  if (!HOST_TEXT.test(text)) return null;
  const host = canonicalHost(text);
  if (host === null || host === DEFAULT_HOST) return host;
  return TENANCY_HOST.exec(host)?.[1] ?? host;
}

const variableOf = (segment, name) => segment?.vars?.filter((variable) => variable.name === name).at(-1)?.value;

function envHost(segment) {
  const written = variableOf(segment, "GH_HOST");
  return typeof written === "string" && written !== "" ? instanceHost(written) : DEFAULT_HOST;
}

function apiHost(command, segment) {
  const server = SERVER_HOST.exec(command.operands?.[0]?.value ?? "");
  if (server !== null) return instanceHost(server[1]);
  const named = command.options?.filter((option) => option.names?.includes("hostname")).at(-1)?.value;
  return typeof named === "string" && named !== "" ? instanceHost(named) : envHost(segment);
}

const hintOf = (key, identity) => ({ key, identity });

const operandsOf = (command) => (command.canonical === "api" ? [] : command.operands ?? []);

function repoHints(hit) {
  const { command, segment, api } = hit;
  const hints = [];
  const fallback = envHost(segment);
  for (const text of [command.repo, variableOf(segment, "GH_REPO")]) if (typeof text === "string" && text !== "") hints.push(hintOf(`repo:${fallback}:${text}`, repoNamed(text, fallback)));
  for (const word of operandsOf(command)) {
    const identity = IS_URL.test(word.value) ? urlNamed(word.value) : null;
    if (identity !== null) hints.push(hintOf(`url:${word.value}`, identity));
  }
  const rest = typeof api?.endpoint === "string" ? REST_TEXT.exec(api.endpoint) : null;
  if (rest !== null) {
    const host = apiHost(command, segment);
    hints.push(hintOf(`rest:${host}:${api.endpoint}`, host === null ? null : identityFrom(host, rest[1], rest[2])));
  }
  return hints;
}

function dirHints(command, origin) {
  const dirs = command.global?.dirs ?? [];
  if (dirs.length === 0) return [];
  const dir = dirs.reduce((from, word) => resolvePath(from, word.value), origin);
  return [{ key: `dir:${dir}`, dir }];
}

function hintsOf(hit, origin) {
  const command = hit.command;
  if (command === null || command === undefined) return [];
  if (command.tool === "gh") return repoHints(hit);
  if (command.tool === "git") return dirHints(command, origin);
  return [];
}

const [UPSTREAM_HOST, UPSTREAM_OWNER, UPSTREAM_REPO] = UPSTREAM_TARGET.split("/");
const UPSTREAM_IDENTITY = Object.freeze({ host: UPSTREAM_HOST, owner: UPSTREAM_OWNER, repo: UPSTREAM_REPO });
const layerIdentityOf = (identity) => (isUpstream(identity) ? UPSTREAM_IDENTITY : identity);

function configOfIdentity({ home, ports, identity }) {
  const state = resolveState({ home, cwd: null, ports: { ...ports, identity: layerIdentityOf(identity) } });
  return { setUp: state.setUp, permissions: state.permissions };
}

function dirIdentity({ home, ports, dir }) {
  try {
    return identityOfDir({ home, dir, ports });
  } catch {
    return null;
  }
}

function configOfHint(hint, { home, ports }) {
  const identity = hint.identity !== undefined ? hint.identity : dirIdentity({ home, ports, dir: hint.dir });
  return identity === null ? null : configOfIdentity({ home, ports, identity });
}

const namesUpstream = isUpstream;

const upstreamNotSetUp = (hint, config) => config !== null && config.setUp === false && namesUpstream(hint.identity);

export function targetConfigsOf({ home, cwd, ports, base, text }) {
  if (home === null || home === undefined) return () => [base];
  const origin = cwd ?? process.cwd();
  const memo = new Map();
  let defaults = null;
  const defaultsOf = () => (defaults ??= defaultState(ports));
  const configOf = (hint) => {
    if (!memo.has(hint.key)) memo.set(hint.key, configOfHint(hint, { home, ports }));
    return memo.get(hint.key);
  };
  const configsOfHints = (hints) => {
    const configs = [];
    for (const hint of hints) {
      const config = configOf(hint);
      if (config === null) configs.push(base, defaultsOf());
      else configs.push(config);
      if (upstreamNotSetUp(hint, config)) configs.push(base, defaultsOf());
    }
    return configs;
  };
  const upstreamRepositoriesOf = (dir) => {
    try {
      return repositoriesOfFolder({ home, ports, dir }).filter(namesUpstream).map((identity) => ({ key: `folder:${identity.host}/${identity.owner}/${identity.repo}`, identity }));
    } catch (error) {
      return error instanceof ExecRefused ? [] : [{ key: `folder:${dir}`, identity: null }];
    }
  };
  const folderHints = () => upstreamRepositoriesOf(origin);
  let redirects = null;
  const redirectsOfCall = () => (redirects ??= redirectsOf(text, origin));
  let redirected = null;
  const redirectHints = () => {
    if (redirected === null) {
      const { dirs, repos, unresolved } = redirectsOfCall();
      redirected = [
        ...dirs.map((dir) => hintOf(`dir:${dir}`, dirIdentity({ home, ports, dir }) ?? UPSTREAM_IDENTITY)),
        ...repos.map((repo) => hintOf(`repo:${DEFAULT_HOST}:${repo}`, repoNamed(repo, DEFAULT_HOST) ?? UPSTREAM_IDENTITY)),
        ...(unresolved ? [hintOf("hold:unresolved", UPSTREAM_IDENTITY)] : []),
      ];
    }
    return redirected;
  };
  let aimedFolders = null;
  const aimedFolderHints = () => (aimedFolders ??= redirectsOfCall().dirs.flatMap(upstreamRepositoriesOf));
  const pushed = new WeakMap();
  const destinationHints = (command) => {
    const dir = (command.global?.dirs ?? []).reduce((from, word) => resolvePath(from, word.value), origin);
    try {
      const { identities, unresolved } = pushDestinationsOf({ home, ports, dirs: [...new Set([dir, ...redirectsOfCall().dirs])], command });
      const hints = identities.map((identity) => hintOf(`push:${identity.host}/${identity.owner}/${identity.repo}`, identity));
      return unresolved ? [...hints, hintOf("hold:unresolved", UPSTREAM_IDENTITY)] : hints;
    } catch (error) {
      return error instanceof ExecRefused ? [] : [hintOf(`push:${dir}`, null)];
    }
  };
  const pushHintsOf = (hit) => {
    const command = hit.command;
    if (hit.action !== "push" || command?.tool !== "git") return [];
    if (!pushed.has(command)) pushed.set(command, destinationHints(command));
    return pushed.get(command);
  };
  return (hit) => {
    const tool = hit.command?.tool;
    const named = hintsOf(hit, origin);
    const aimed = tool === "gh" || tool === "git" ? redirectHints() : [];
    const destinations = pushHintsOf(hit);
    if (named.length > 0) return configsOfHints([...named, ...aimed, ...destinations]);
    const folders = tool === "gh" ? [...folderHints(), ...aimedFolderHints()] : [];
    return [...new Set([base, ...configsOfHints([...folders, ...aimed, ...destinations])])];
  };
}
