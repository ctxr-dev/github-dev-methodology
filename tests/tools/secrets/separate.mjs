import { passesFilters } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/engine.mjs";
import { CORE_RULES } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { MAX_EXAMPLE, joinExample } from "./rules.mjs";

export const UNSPLITTABLE = "no cut leaves both halves of its example clear of every rule";

const KEY_LENGTH = 3;
const LOW_SURROGATE_FIRST = 0xdc00;
const LOW_SURROGATE_LAST = 0xdfff;
const scanners = new WeakMap();

const described = (rule) => ({ ...rule, minEntropy: rule.minEntropy ?? 0, minLength: rule.minLength ?? 0 });

function scannerOf(rule) {
  let scanner = scanners.get(rule);
  if (scanner === undefined) {
    scanner = new RegExp(rule.regex, `${rule.flags}gd`);
    scanners.set(rule, scanner);
  }
  return scanner;
}

function firesOn(rule, text) {
  const scanner = scannerOf(rule);
  scanner.lastIndex = 0;
  for (let match = scanner.exec(text); match !== null; match = scanner.exec(text)) {
    if (match[0].length === 0) {
      scanner.lastIndex += 1;
      continue;
    }
    const groups = match.indices.groups ?? {};
    const [from, to] = groups.secret ?? groups.lone ?? match.indices[0];
    if (passesFilters(rule, text.slice(from, to))) return true;
  }
  return false;
}

function literalIndex(rules) {
  const index = new Map();
  for (const rule of rules) {
    for (const literal of rule.literals) {
      const lowered = literal.toLowerCase();
      const key = lowered.slice(0, KEY_LENGTH);
      const bucket = index.get(key) ?? [];
      bucket.push({ literal: lowered, rule });
      index.set(key, bucket);
    }
  }
  return index;
}

function candidatesIn(index, text) {
  const lower = text.toLowerCase();
  const found = new Set();
  for (let at = 0; at + KEY_LENGTH <= lower.length; at += 1) {
    for (const entry of index.get(lower.slice(at, at + KEY_LENGTH)) ?? []) {
      if (lower.startsWith(entry.literal, at)) found.add(entry.rule);
    }
  }
  return found;
}

function holdsASecret(index, text) {
  for (const rule of candidatesIn(index, text)) {
    if (firesOn(rule, text)) return true;
  }
  return false;
}

const widest = (ranges) => ranges.reduce((best, range) => (best === null || range[1] - range[0] > best[1] - best[0] ? range : best), null);

export function secretSpan(rule, text) {
  const match = new RegExp(rule.regex, `${rule.flags}d`).exec(text);
  if (match === null) return null;
  const groups = match.indices.slice(1).filter((range) => range !== undefined && range[1] > range[0]);
  return widest(groups) ?? match.indices[0];
}

const PREFIX_ROOM = 6;

function cutsFor(text, [start, end]) {
  const anchor = Math.min(start + PREFIX_ROOM, (start + end) / 2);
  const cuts = [];
  for (let at = start + 1; at < end; at += 1) {
    const code = text.charCodeAt(at);
    if (code < LOW_SURROGATE_FIRST || code > LOW_SURROGATE_LAST) cuts.push(at);
  }
  return cuts.sort((left, right) => Math.abs(left - anchor) - Math.abs(right - anchor));
}

const storedForm = (left, right) => JSON.stringify([left, right]);

function separate(rule, text, index) {
  const span = secretSpan(rule, text) ?? [0, text.length];
  for (const at of cutsFor(text, span)) {
    const left = text.slice(0, at);
    const right = text.slice(at);
    if (![left, right, storedForm(left, right)].some((part) => holdsASecret(index, part))) return [left, right];
  }
  return null;
}

const pairsFor = (rule, examples, index) => examples.map((example) => separate(rule, joinExample(example), index)).filter((pair) => pair !== null);

function sampledPairs(rule, sample, index) {
  const text = sample === null ? null : sample(rule.regex, rule.flags);
  if (typeof text !== "string" || text === "" || text.length > MAX_EXAMPLE) return [];
  if (rule.examples.some((example) => joinExample(example) === text)) return [];
  return pairsFor(rule, [text], index);
}

export function separateExamples(rules, sample = null) {
  const index = literalIndex([...CORE_RULES, ...rules.map(described)]);
  const kept = [];
  const resampled = [];
  const unsplittable = [];
  for (const rule of rules) {
    const own = pairsFor(rule, rule.examples, index);
    const pairs = own.length > 0 ? own : sampledPairs(rule, sample, index);
    if (pairs.length === 0) unsplittable.push({ id: rule.id, source: rule.source });
    else kept.push({ ...rule, examples: pairs });
    if (own.length === 0 && pairs.length > 0) resampled.push(rule.id);
  }
  return { kept, resampled, unsplittable };
}
