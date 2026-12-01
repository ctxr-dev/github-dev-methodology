import { readFileSync } from "node:fs";
import { SWITCH_KINDS, readSwitches } from "../core/switch.mjs";
import { switchFile } from "../core/paths.mjs";

const KNOWN = new Set(["v", ...SWITCH_KINDS]);
const OFF = Object.freeze(Object.fromEntries(SWITCH_KINDS.map((kind) => [kind, Object.freeze({ active: false, until: null })])));
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export function hookSwitches({ home, now = Date.now(), read = readFileSync }) {
  if (home === null || home === undefined) return OFF;
  let text;
  try {
    text = read(switchFile(home), "utf8");
  } catch {
    return OFF;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return OFF;
  }
  if (!isObject(parsed) || Object.keys(parsed).some((key) => !KNOWN.has(key))) return OFF;
  return readSwitches({ home, now, read: () => text });
}
