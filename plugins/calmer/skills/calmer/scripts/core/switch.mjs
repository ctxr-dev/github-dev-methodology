import { readFileSync } from "node:fs";
import { ON_DISK_VERSION } from "./fs-atomic.mjs";
import { switchFile } from "./paths.mjs";

export const SWITCH_KINDS = Object.freeze(["guard", "secrets"]);
export const MAX_AHEAD_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_DURATION = "1h";
const UNITS = { m: 60 * 1000, h: 60 * 60 * 1000 };

export class SwitchRefused extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "SwitchRefused";
  }
}

const INACTIVE = Object.freeze({ active: false, until: null });

function judge(entry, now) {
  const until = Date.parse(entry?.until);
  if (!Number.isFinite(until) || until <= now || until - now > MAX_AHEAD_MS) return INACTIVE;
  return { active: true, until: new Date(until).toISOString() };
}

const KNOWN_KEYS = new Set(["v", ...SWITCH_KINDS]);
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isUnderstood = (parsed) => isObject(parsed) && parsed.v === ON_DISK_VERSION && Object.keys(parsed).every((key) => KNOWN_KEYS.has(key));

export const SWITCH_FILE_STATE = Object.freeze({ absent: "absent", understood: "understood", notUnderstood: "not-understood" });

export function readSwitchFile({ home, read = readFileSync }) {
  let parsed;
  try {
    parsed = JSON.parse(read(switchFile(home), "utf8"));
  } catch (error) {
    const missing = error?.code === "ENOENT";
    return { state: missing ? SWITCH_FILE_STATE.absent : SWITCH_FILE_STATE.notUnderstood, value: null };
  }
  return isUnderstood(parsed) ? { state: SWITCH_FILE_STATE.understood, value: parsed } : { state: SWITCH_FILE_STATE.notUnderstood, value: null };
}

export function readSwitches({ home, now = Date.now(), read = readFileSync }) {
  const file = readSwitchFile({ home, read }).value;
  return Object.fromEntries(SWITCH_KINDS.map((kind) => [kind, judge(file?.[kind], now)]));
}

export function parseDuration(text = DEFAULT_DURATION) {
  const match = /^(\d+)([mh])$/.exec(text);
  if (match === null) throw new SwitchRefused(`"${text}" is not a duration such as 30m or 2h`);
  const milliseconds = Number(match[1]) * UNITS[match[2]];
  if (milliseconds <= 0 || milliseconds > MAX_AHEAD_MS) throw new SwitchRefused("a switch lasts at most 24 hours");
  return milliseconds;
}

export async function writeSwitch({ home, kind, action, duration, now = Date.now(), atomic, ancestor, isTerminal }) {
  if (!SWITCH_KINDS.includes(kind)) throw new SwitchRefused(`"${kind}" is not a switch`);
  if (ancestor !== null) throw new SwitchRefused("this command refuses to run under a client: run it in your own terminal");
  if (isTerminal !== true) throw new SwitchRefused("this command needs a terminal");
  const path = switchFile(home);
  const current = atomic.readKind("switch", path);
  const next = { v: ON_DISK_VERSION, ...(current.status === "ok" ? current.value : {}) };
  for (const key of Object.keys(next)) if (!KNOWN_KEYS.has(key)) delete next[key];
  if (action === "off") next[kind] = { until: new Date(now + parseDuration(duration)).toISOString() };
  else delete next[kind];
  await atomic.writeKind("switch", path, next);
  return next;
}
