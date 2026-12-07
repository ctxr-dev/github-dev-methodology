import { join, resolve } from "node:path";
import { filterSessionText } from "../config/session-text.mjs";
import { LOCK_KEYS, lockSentence } from "../init/cards.mjs";
import { pathDiffersLine } from "../init/codex-rules.mjs";
import { rowsOf } from "../registry/rows.mjs";

export const SESSION_MAX = 8000;
export const SETTINGS_MAX = 3000;
export const MAX_SPLITTING_LINES = 2;
export const HEADER = "Calmer is set up in this repository.";
export const CUT_NOTE = "\n(more not shown)";

export const DEFAULT_GUARD = Object.freeze({
  hookSwitches: Object.freeze(["HUSKY", "SKIP", "LEFTHOOK", "LEFTHOOK_EXCLUDE", "OVERCOMMIT_DISABLE"]),
  gitVariables: Object.freeze(["GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM", "GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "XDG_CONFIG_HOME"]),
  gitPrefixes: Object.freeze(["GIT_CONFIG_KEY_", "GIT_CONFIG_VALUE_"]),
});

const CLIENT_HOMES = Object.freeze([["CLAUDE_CONFIG_DIR", ".claude"], ["CODEX_HOME", ".codex"], ["PI_CODING_AGENT_DIR", join(".omp", "agent")]]);
const SWITCH_TEXT = Object.freeze({
  locks: (time) => `Calmer's locks are switched off until ${time}. Type calmer config guard on in your terminal to switch them on again.`,
  secrets: (time) => `Calmer's secret checks are switched off until ${time}. Type calmer config guard on in your terminal to switch them on again.`,
});
const VERSION = /^(\d+)\.(\d+)\.(\d+)/;
const MORE = ", and more";
const SAFE_TEXT = /^[A-Za-z0-9_.-]{1,40}$/;

export const switchLine = (kind, time) => SWITCH_TEXT[kind](time);
export const launchVariableLine = (name) => `${name} is set in your launch environment. It can switch off git hooks or change the settings that git uses for every command. If you did not set it on purpose, look for it in your shell startup files.`;
export const homeVariableLine = (name, folder) => `${name} is set in your launch environment and moves the settings folder of your client to ${folder}. Calmer protects the files there as it protects the default folder. If you did not set it on purpose, look for it in your shell startup files.`;
export const untestedLine = (client, version) => `locks untested on ${client} ${version}`;

export function isNewerVersion(version, tested) {
  const found = VERSION.exec(String(version));
  const base = VERSION.exec(String(tested));
  if (found === null || base === null) return false;
  for (let part = 1; part <= 3; part += 1) {
    const difference = Number(found[part]) - Number(base[part]);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

const MAX_TIME = 8.64e15;
const clock = (until) => new Date(until).toISOString().replace(/\.\d{3}Z$/, "Z");

function switchLines(switches, now) {
  return switches.filter((entry) => Number.isFinite(entry.until) && entry.until <= MAX_TIME && entry.until > now && Object.hasOwn(SWITCH_TEXT, entry.kind)).map((entry) => switchLine(entry.kind, clock(entry.until)));
}

function launchNames(env, guard) {
  const exact = new Set([...guard.hookSwitches, ...guard.gitVariables]);
  const prefixed = (name) => guard.gitPrefixes.some((prefix) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)));
  return Object.keys(env).filter((name) => typeof env[name] === "string" && (exact.has(name) || prefixed(name))).sort();
}

function homeLines(env, account) {
  return CLIENT_HOMES.flatMap(([name, folder]) => {
    const value = env[name];
    if (typeof value !== "string" || value === "") return [];
    return resolve(value) === resolve(join(account, folder)) ? [] : [homeVariableLine(name, filterSessionText(value))];
  });
}

export function launchEnvironmentLines({ env = {}, account = "", guard = DEFAULT_GUARD }) {
  return [...launchNames(env, guard).map(launchVariableLine), ...homeLines(env, account)];
}

const shownValue = (value) => (typeof value === "boolean" || typeof value === "number" ? String(value) : typeof value === "string" && SAFE_TEXT.test(value) ? value : null);

function settingsLine(effective, skip) {
  const parts = Object.keys(effective).sort().filter((key) => !skip.has(key)).flatMap((key) => {
    const shown = shownValue(effective[key]);
    return shown === null ? [] : [`${key}=${shown}`];
  });
  if (parts.length === 0) return [];
  let line = "Settings in force: ";
  for (const part of parts) {
    if (line.length + part.length + 2 + MORE.length > SETTINGS_MAX) return [`${line}${MORE}`];
    line += line.endsWith(": ") ? part : `, ${part}`;
  }
  return [line];
}

function flaggedLines(effective, registry) {
  return [...rowsOf(registry).values()].filter((row) => row.sessionContext === true).flatMap((row) => {
    const value = effective[row.id];
    if (value === null || value === undefined || value === "") return [];
    return [`${row.id}: ${filterSessionText(typeof value === "string" ? value : JSON.stringify(value))}`];
  });
}

function cutAtLine(text, limit) {
  const at = text.lastIndexOf("\n", limit);
  return text.slice(0, at > 0 ? at : limit).replace(/[\ud800-\udbff]$/, "");
}

function fittingTrailing(trailing, tailLength) {
  let budget = SESSION_MAX - tailLength - 1 - HEADER.length - CUT_NOTE.length;
  const kept = [];
  for (const line of trailing) {
    budget -= line.length + 1;
    if (budget < 0) break;
    kept.push(line);
  }
  return kept;
}

export function buildSessionContext({ active = false, effective = {}, registry = new Map(), switches = [], splitting = [], env = {}, account = "", client = null, guard = DEFAULT_GUARD, codexRules = null, trailing = [], now = Date.now() }) {
  if (active !== true) return { text: "", length: 0, truncated: false };
  const flagged = new Set([...rowsOf(registry).values()].filter((row) => row.sessionContext === true).map((row) => row.id));
  const lines = [
    HEADER,
    ...switchLines(switches, now),
    ...launchEnvironmentLines({ env, account, guard }),
    ...(client !== null && isNewerVersion(client.version, client.testedUpTo) ? [untestedLine(filterSessionText(client.id), filterSessionText(client.version))] : []),
    ...(codexRules?.state === "differs" ? [pathDiffersLine(filterSessionText(codexRules.written), filterSessionText(codexRules.running))] : []),
    ...splitting.slice(0, MAX_SPLITTING_LINES).map(filterSessionText),
    ...flaggedLines(effective, registry),
    ...settingsLine(effective, new Set([...LOCK_KEYS, "active", ...flagged])),
  ];
  const tail = lockSentence(effective);
  const shown = fittingTrailing(trailing, tail.length);
  const after = shown.map((line) => `\n${line}`).join("");
  const room = SESSION_MAX - tail.length - 1 - after.length;
  let body = lines.join("\n");
  const bodyCut = body.length > room;
  if (bodyCut) body = `${cutAtLine(body, room - CUT_NOTE.length)}${CUT_NOTE}`;
  const text = `${body}\n${tail}${after}`;
  return { text, length: text.length, truncated: bodyCut || shown.length < trailing.length };
}
