import { ConvertError, convertRegex } from "./convert.mjs";
import { requiredLiterals, shortestMatch } from "./literals.mjs";

export class Dropped extends Error {
  constructor(message) {
    super(message);
    this.name = "Dropped";
  }
}

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._/-]*$/;
const DEFAULT_MIN_LENGTH = 16;
const MIN_MATCH = 8;
export const MAX_EXAMPLE = 400;

export const joinExample = (example) => (Array.isArray(example) ? example.join("") : example);

export function readRules(text) {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Dropped("a rules file holds a JSON array");
  return parsed;
}

function prefixFor(regex, literals, registry) {
  const start = regex.replace(/^\\b/, "");
  if (literals.length !== 1 || !start.startsWith(literals[0])) return undefined;
  for (let size = Math.min(8, literals[0].length); size >= 1; size -= 1) {
    const candidate = literals[0].slice(0, size);
    if (Object.hasOwn(registry, candidate)) return candidate;
  }
  return undefined;
}

function convert(regex) {
  try {
    return convertRegex(regex);
  } catch (error) {
    if (error instanceof ConvertError) throw new Dropped(error.message);
    throw error;
  }
}

export const hasExamples = (raw) => Array.isArray(raw?.examples) && raw.examples.length > 0;

export const originOf = (raw, rule) =>
  hasExamples(raw) && rule.examples.every((example) => raw.examples.some((upstream) => joinExample(upstream).includes(example))) ? "upstream" : "sampled";

export function focusExample(text, regex, flags) {
  const match = new RegExp(regex, flags).exec(text);
  if (match === null) return text;
  const from = match.index === 0 ? 0 : text.lastIndexOf("\n", match.index - 1) + 1;
  const stop = text.indexOf("\n", match.index + match[0].length);
  const lines = text.slice(from, stop === -1 ? text.length : stop);
  return new RegExp(regex, flags).test(lines) ? lines : text;
}

const validExample = (example) =>
  typeof example === "string" ? example !== "" : Array.isArray(example) && example.length === 2 && example.every((part) => typeof part === "string" && part !== "");

function checkExamples(examples, regex, flags) {
  const tester = new RegExp(regex, flags);
  examples.forEach((example, index) => {
    if (!validExample(example)) throw new Dropped(`example ${index + 1} is not a string or a pair of strings`);
    if (!tester.test(joinExample(example))) throw new Dropped(`example ${index + 1} does not match after conversion`);
  });
}

function examplesOf(raw, regex, flags, sample) {
  if (hasExamples(raw)) {
    checkExamples(raw.examples, regex, flags);
    const focused = raw.examples.map((example) => focusExample(joinExample(example), regex, flags));
    const fitting = [...new Set(focused.filter((text) => text.length <= MAX_EXAMPLE))];
    if (fitting.length > 0) return fitting;
  }
  const text = sample === null ? null : sample(regex, flags);
  if (text === null || text === undefined) throw new Dropped("a rule needs at least one example");
  if (text.length > MAX_EXAMPLE) throw new Dropped(`its only example is over ${MAX_EXAMPLE} characters`);
  checkExamples([text], regex, flags);
  return [text];
}

export function toRule(sourceName, raw, registry = {}, sample = null) {
  if (typeof raw?.id !== "string" || typeof raw.regex !== "string") throw new Dropped("a rule needs an id and a regex");
  const id = `${sourceName}/${raw.id.toLowerCase().replaceAll(/[^a-z0-9._/-]+/g, "-").replace(/^[^a-z0-9]+/, "")}`;
  if (!ID_PATTERN.test(id)) throw new Dropped(`the id ${id} is not valid`);
  const converted = convert(raw.regex);
  const flags = [...new Set(`${converted.flags}${raw.flags ?? ""}`.split(""))].filter((letter) => "imsu".includes(letter)).join("");
  const literals = requiredLiterals(converted.regex, flags);
  if (literals.length === 0) throw new Dropped("no literal of 3 to 64 printable characters");
  const shortest = shortestMatch(converted.regex, flags);
  if (shortest < MIN_MATCH) throw new Dropped(`its shortest match is ${shortest} characters, a secret needs at least ${MIN_MATCH}`);
  const examples = examplesOf(raw, converted.regex, flags, sample);
  const tier = raw.entropy === undefined ? 1 : 2;
  if (tier === 2 && !(typeof raw.entropy === "number" && raw.entropy >= 0 && raw.entropy <= 8)) throw new Dropped("entropy must be a number from 0 to 8");
  const rule = { id, source: sourceName, tier, literals, regex: converted.regex, flags, examples };
  if (tier === 2) Object.assign(rule, { minEntropy: raw.entropy, minLength: raw.minLength ?? DEFAULT_MIN_LENGTH });
  const prefix = prefixFor(converted.regex, literals, registry);
  if (prefix !== undefined) rule.prefix = prefix;
  if (raw.heuristic === true) rule.heuristic = true;
  return rule;
}
