import { resolve as resolvePath } from "node:path";
import { defaultState, identityOfDir, resolveState } from "./state.mjs";

const DEFAULT_HOST = "github.com";
const REPO_TEXT = /^(?:([a-z0-9][a-z0-9.-]*)\/)?([\w.-]+)\/([\w.-]+)$/i;
const URL_TEXT = /^https?:\/\/([^/\s]+)\/([^/\s]+)\/([^/\s?#]+)/i;
const REST_TEXT = /^(?:https?:\/\/[^/\s]+)?\/?repos\/([^/\s]+)\/([^/\s]+)/i;
const IS_URL = /^https?:\/\//i;

const identityFrom = (host, owner, repo) => ({ host: host.toLowerCase(), owner: owner.toLowerCase(), repo: repo.toLowerCase() });

function repoNamed(text) {
  const found = REPO_TEXT.exec(text);
  return found === null ? null : identityFrom(found[1] ?? DEFAULT_HOST, found[2], found[3]);
}

function urlNamed(text) {
  const found = URL_TEXT.exec(text);
  return found === null ? null : identityFrom(found[1], found[2], found[3]);
}

function restNamed(endpoint) {
  const found = REST_TEXT.exec(endpoint);
  return found === null ? null : identityFrom(DEFAULT_HOST, found[1], found[2]);
}

const hintOf = (key, identity) => ({ key, identity });

const operandsOf = (command) => (command.canonical === "api" ? [] : command.operands ?? []);

function repoHints(hit) {
  const { command, segment, api } = hit;
  const hints = [];
  const leading = segment?.vars?.find((variable) => variable.name === "GH_REPO");
  for (const text of [command.repo, leading?.value]) if (typeof text === "string" && text !== "") hints.push(hintOf(`repo:${text}`, repoNamed(text)));
  for (const word of operandsOf(command)) {
    const identity = IS_URL.test(word.value) ? urlNamed(word.value) : null;
    if (identity !== null) hints.push(hintOf(`url:${word.value}`, identity));
  }
  const rest = typeof api?.endpoint === "string" ? restNamed(api.endpoint) : null;
  if (rest !== null) hints.push(hintOf(`rest:${api.endpoint}`, rest));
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

function configOfIdentity({ home, ports, identity }) {
  const state = resolveState({ home, cwd: null, ports: { ...ports, identity } });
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

export function targetConfigsOf({ home, cwd, ports, base }) {
  if (home === null || home === undefined) return () => [base];
  const origin = cwd ?? process.cwd();
  const memo = new Map();
  let defaults = null;
  const defaultsOf = () => (defaults ??= defaultState(ports));
  const configOf = (hint) => {
    if (!memo.has(hint.key)) memo.set(hint.key, configOfHint(hint, { home, ports }));
    return memo.get(hint.key);
  };
  return (hit) => {
    const hints = hintsOf(hit, origin);
    if (hints.length === 0) return [base];
    const configs = [];
    for (const hint of hints) {
      const config = configOf(hint);
      if (config === null) configs.push(base, defaultsOf());
      else configs.push(config);
    }
    return configs;
  };
}
