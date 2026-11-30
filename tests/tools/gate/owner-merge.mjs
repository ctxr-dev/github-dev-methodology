import { GateError, EXIT } from "./errors.mjs";
import { showFile } from "./git.mjs";

export const LISTS_FILE = "openspec/ownership/_lists.json";
export const OWNER_SENTENCE = "this pull request touches the owner-merge list and is merged by the owner";

const GLOB_TOKEN = /\*\*\/|\*\*|\*|[.+^$()|[\]\\?]/g;
const GLOB_REGEX = { "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*" };
const FLAT_BRACES = /^(?:[^{}]|\{[^{}]*\})*$/;

export function expandBraces(pattern) {
  const open = pattern.indexOf("{");
  const close = open === -1 ? -1 : pattern.indexOf("}", open);
  if (close === -1) return [pattern];
  const head = pattern.slice(0, open);
  const tail = pattern.slice(close + 1);
  return pattern.slice(open + 1, close).split(",").flatMap((option) => expandBraces(`${head}${option}${tail}`));
}

function toRegExp(pattern) {
  const source = pattern.replace(GLOB_TOKEN, (token) => GLOB_REGEX[token] ?? `\\${token}`);
  return new RegExp(`^${source}$`, "s");
}

export function matchesPattern(pattern, path) {
  const folder = pattern.endsWith("/**") ? pattern.slice(0, -3) : null;
  return folder === path || toRegExp(pattern).test(path);
}

export function ownerMergeHits(patterns, paths) {
  const expanded = patterns.flatMap(expandBraces);
  return paths.filter((path) => expanded.some((pattern) => matchesPattern(pattern, path)));
}

function readOwnerMerge(text) {
  try {
    return JSON.parse(text).ownerMerge;
  } catch {
    throw new GateError(`${LISTS_FILE} at the base tip is not valid JSON`, EXIT.ownerOnly);
  }
}

export function ownerMergePatterns(cwd, base) {
  const text = showFile(cwd, base, LISTS_FILE);
  if (text === null) throw new GateError(`${LISTS_FILE} is missing at the base tip: ${OWNER_SENTENCE}`, EXIT.ownerOnly);
  const patterns = readOwnerMerge(text);
  if (!Array.isArray(patterns)) throw new GateError(`${LISTS_FILE} at the base tip has no ownerMerge list`, EXIT.ownerOnly);
  const unbalanced = patterns.find((pattern) => !FLAT_BRACES.test(pattern));
  if (unbalanced !== undefined) {
    throw new GateError(`${LISTS_FILE} at the base tip has a pattern with nested or unbalanced braces: ${unbalanced}`, EXIT.ownerOnly);
  }
  return patterns;
}
