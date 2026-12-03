import { Unsupported, parseRegex } from "./regex-tree.mjs";

export const MIN_LITERAL = 3;
export const MAX_LITERAL = 64;
export const MAX_LITERALS = 32;

const PRINTABLE_RUN = /[\x20-\x7e]+/g;
const LAST_CODE_UNIT = 0xffff;
const memberCache = new Map();

const unique = (texts) => [...new Set(texts)];

function bounded(texts) {
  const distinct = unique(texts);
  return distinct.length <= MAX_LITERALS ? distinct : null;
}

function enumerate(piece, flags) {
  const tester = new RegExp(`^(?:${piece})$`, flags);
  const fold = flags.includes("i") ? (char) => char.toLowerCase() : (char) => char;
  const members = new Set();
  for (let code = 0; code <= LAST_CODE_UNIT; code += 1) {
    const char = String.fromCharCode(code);
    if (!tester.test(char)) continue;
    if (code < 0x20 || code > 0x7e) return null;
    members.add(fold(char));
    if (members.size > MAX_LITERALS) return null;
  }
  return [...members];
}

function setMembers(piece, flags) {
  const key = `${flags}/${piece}`;
  if (!memberCache.has(key)) {
    try {
      memberCache.set(key, enumerate(piece, flags.replaceAll(/[gy]/g, "")));
    } catch {
      memberCache.set(key, null);
    }
  }
  return memberCache.get(key);
}

function finite(node) {
  if (node.type === "lit") return [node.text];
  if (node.type === "edge" || node.type === "look") return [""];
  if (node.type === "alt") {
    const parts = node.options.map(finite);
    return parts.includes(null) ? null : bounded(parts.flat());
  }
  if (node.type !== "seq") return null;
  let joined = [""];
  for (const item of node.items) {
    const next = finite(item);
    if (next === null) return null;
    joined = bounded(joined.flatMap((head) => next.map((tail) => head + tail)));
    if (joined === null) return null;
  }
  return joined;
}

const longest = (runs) => runs.reduce((best, run) => (run.length > best.length ? run : best), "");

function usable(texts) {
  const parts = texts.map((text) => longest(text.match(PRINTABLE_RUN) ?? []).slice(0, MAX_LITERAL));
  if (parts.some((part) => part.length < MIN_LITERAL)) return null;
  return bounded(parts);
}

const shortestOf = (texts) => Math.min(...texts.map((text) => text.length));

const outranks = (left, right) => shortestOf(left) > shortestOf(right) || (shortestOf(left) === shortestOf(right) && left.length < right.length);

function best(candidateSets) {
  let winner = null;
  for (const texts of candidateSets) {
    const picked = usable(texts);
    if (picked !== null && (winner === null || outranks(picked, winner))) winner = picked;
  }
  return winner;
}

function widening(item, run, flags) {
  const needed = shortestOf(run) >= 1 && shortestOf(run) < MIN_LITERAL;
  const head = item.type === "rep" && item.min >= 1 ? item.node : item;
  return needed && head.type === "set" ? setMembers(head.piece, flags) : null;
}

const append = (run, next) => bounded(run.flatMap((head) => next.map((tail) => head + tail)));

function sequenceCandidates(items, flags) {
  const found = [];
  let run = [""];
  for (const item of items) {
    const next = finite(item);
    const extended = next === null ? null : append(run, next);
    if (extended !== null) {
      run = extended;
      continue;
    }
    const wide = next === null ? widening(item, run, flags) : null;
    const widened = wide === null ? null : append(run, wide);
    if (widened !== null) {
      found.push(widened);
      run = [""];
      continue;
    }
    found.push(run);
    run = next ?? [""];
    if (next === null) found.push(...candidates(item, flags));
  }
  found.push(run);
  return found;
}

function candidates(node, flags) {
  if (node.type === "lit") return [[node.text]];
  if (node.type === "seq") return sequenceCandidates(node.items, flags);
  if (node.type === "rep") return node.min >= 1 ? candidates(node.node, flags) : [];
  if (node.type !== "alt") return [];
  const picks = node.options.map((option) => best(candidates(option, flags)));
  return picks.includes(null) ? [] : [picks.flat()];
}

function shortest(node) {
  if (node.type === "lit") return node.text.length;
  if (node.type === "set") return 1;
  if (node.type === "seq") return node.items.reduce((sum, item) => sum + shortest(item), 0);
  if (node.type === "alt") return Math.min(...node.options.map(shortest));
  if (node.type === "rep") return node.min * shortest(node.node);
  return 0;
}

function parsed(regex, flags) {
  try {
    return parseRegex(regex, flags.includes("u"));
  } catch (error) {
    if (error instanceof Unsupported) return null;
    throw error;
  }
}

export function requiredLiterals(regex, flags = "") {
  const tree = parsed(regex, flags);
  return tree === null ? [] : (best(candidates(tree, flags)) ?? []);
}

export function shortestMatch(regex, flags = "") {
  const tree = parsed(regex, flags);
  return tree === null ? Infinity : shortest(tree);
}
