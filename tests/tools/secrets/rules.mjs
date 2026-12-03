import { ConvertError, convertRegex } from "./convert.mjs";

export class Dropped extends Error {
  constructor(message) {
    super(message);
    this.name = "Dropped";
  }
}

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._/-]*$/;
const PRINTABLE = /^[\x20-\x7e]+$/;
const MIN_LITERAL = 3;
const MAX_LITERAL = 64;
const MAX_ALTERNATIVES = 8;
const DEFAULT_MIN_LENGTH = 16;

export const joinExample = (example) => (Array.isArray(example) ? example.join("") : example);

export function readRules(text) {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Dropped("a rules file holds a JSON array");
  return parsed;
}

function splitTopLevel(source) {
  const parts = [];
  let depth = 0;
  let inClass = false;
  let from = 0;
  for (let at = 0; at < source.length; at += 1) {
    const ch = source[at];
    if (ch === "\\") at += 1;
    else if (inClass) inClass = ch !== "]";
    else if (ch === "[") inClass = true;
    else if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (ch === "|" && depth === 0) {
      parts.push(source.slice(from, at));
      from = at + 1;
    }
  }
  parts.push(source.slice(from));
  return parts;
}

function longestRun(part) {
  let depth = 0;
  let inClass = false;
  let run = "";
  let best = "";
  const close = () => {
    if (run.length > best.length) best = run;
    run = "";
  };
  for (let at = 0; at < part.length; at += 1) {
    const ch = part[at];
    if (inClass) {
      if (ch === "\\") at += 1;
      else if (ch === "]") inClass = false;
    } else if (ch === "\\") {
      const next = part[at + 1] ?? "";
      at += 1;
      if (depth === 0 && next !== "" && !/[A-Za-z0-9]/.test(next)) run += next;
      else close();
    } else if (ch === "[") {
      close();
      inClass = true;
    } else if (ch === "(") {
      close();
      depth += 1;
    } else if (ch === ")") {
      close();
      depth -= 1;
    } else if (depth > 0) continue;
    else if (ch === "*" || ch === "?") {
      run = run.slice(0, -1);
      close();
    } else if (ch === "{") {
      run = run.slice(0, -1);
      close();
      at = Math.max(at, part.indexOf("}", at));
    } else if ("+.^$".includes(ch)) close();
    else run += ch;
  }
  close();
  return best;
}

export function literalsOf(regex) {
  const picks = splitTopLevel(regex).map(longestRun);
  if (picks.length > MAX_ALTERNATIVES || picks.some((pick) => pick.length < MIN_LITERAL)) return [];
  const unique = [...new Set(picks.map((pick) => pick.slice(0, MAX_LITERAL)))];
  return unique.every((pick) => PRINTABLE.test(pick)) ? unique : [];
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

function keywordLiterals(raw) {
  const words = Array.isArray(raw.keywords) ? raw.keywords : [];
  return words.filter((word) => typeof word === "string" && word.length >= MIN_LITERAL && word.length <= MAX_LITERAL && PRINTABLE.test(word));
}

export const hasExamples = (raw) => Array.isArray(raw?.examples) && raw.examples.length > 0;

function examplesOf(raw, regex, flags, sample) {
  if (hasExamples(raw)) return raw.examples;
  const text = sample === null ? null : sample(regex, flags);
  if (text === null || text === undefined) throw new Dropped("a rule needs at least one example");
  return [text];
}

function checkExamples(examples, regex, flags) {
  const tester = new RegExp(regex, flags);
  examples.forEach((example, index) => {
    const valid = typeof example === "string" ? example !== "" : Array.isArray(example) && example.length === 2 && example.every((part) => typeof part === "string" && part !== "");
    if (!valid) throw new Dropped(`example ${index + 1} is not a string or a pair of strings`);
    if (!tester.test(joinExample(example))) throw new Dropped(`example ${index + 1} does not match after conversion`);
  });
}

export function toRule(sourceName, raw, registry = {}, sample = null) {
  if (typeof raw?.id !== "string" || typeof raw.regex !== "string") throw new Dropped("a rule needs an id and a regex");
  const id = `${sourceName}/${raw.id.toLowerCase().replaceAll(/[^a-z0-9._/-]+/g, "-").replace(/^[^a-z0-9]+/, "")}`;
  if (!ID_PATTERN.test(id)) throw new Dropped(`the id ${id} is not valid`);
  const converted = convert(raw.regex);
  const flags = [...new Set(`${converted.flags}${raw.flags ?? ""}`.split(""))].filter((letter) => "imsu".includes(letter)).join("");
  let literals = literalsOf(converted.regex);
  if (literals.length === 0 && flags.includes("i")) literals = keywordLiterals(raw);
  if (literals.length === 0) throw new Dropped("no literal of 3 to 64 printable characters");
  const examples = examplesOf(raw, converted.regex, flags, sample);
  checkExamples(examples, converted.regex, flags);
  const tier = raw.entropy === undefined ? 1 : 2;
  if (tier === 2 && !(typeof raw.entropy === "number" && raw.entropy >= 0 && raw.entropy <= 8)) throw new Dropped("entropy must be a number from 0 to 8");
  const rule = { id, source: sourceName, tier, literals, regex: converted.regex, flags, examples };
  if (tier === 2) Object.assign(rule, { minEntropy: raw.entropy, minLength: raw.minLength ?? DEFAULT_MIN_LENGTH });
  const prefix = prefixFor(converted.regex, literals, registry);
  if (prefix !== undefined) rule.prefix = prefix;
  if (raw.heuristic === true) rule.heuristic = true;
  return rule;
}
