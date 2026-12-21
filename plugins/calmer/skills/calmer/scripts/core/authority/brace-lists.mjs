import { readWord } from "./words.mjs";

export const MAX_ALTERNATIVES = 256;
export const MAX_WORD_LENGTH = 4096;

const SEQUENCE = /^(-?\d+|[A-Za-z])\.\.(-?\d+|[A-Za-z])(?:\.\.(\d+))?$/;
const PADDED = /^-?0\d|^-0$/;
const CURRENT_DIRECTORY = /^~\+(?=\/|$)/;
const UNKNOWN_DIRECTORY = /^~(?:-|[+-]?\d+)(?=\/|$)/;
const LITERAL_GROUP = Symbol("literal-group");

const atomsOf = (text) => [...text].map((char) => ({ raw: char, char }));
const rawOf = (atoms) => atoms.map((atom) => atom.raw).join("");

function groupAt(atoms, start) {
  const commas = [];
  let depth = 0;
  for (let at = start + 1; at < atoms.length; at += 1) {
    const char = atoms[at].char;
    if (char === "{") depth += 1;
    else if (char === "}" && depth === 0) return { end: at, commas };
    else if (char === "}") depth -= 1;
    else if (char === "," && depth === 0) commas.push(at);
  }
  return null;
}

function sequenceOf(text, limit) {
  const match = SEQUENCE.exec(text);
  if (match === null) return null;
  const [, from, to, step] = match;
  const numeric = /\d/.test(from);
  const stride = step === undefined ? 1 : Number(step);
  if (numeric !== /\d/.test(to) || stride < 1) return null;
  if (numeric && (PADDED.test(from) || PADDED.test(to))) return null;
  if (!numeric && /[A-Z]/.test(from) !== /[A-Z]/.test(to)) return null;
  const first = numeric ? Number(from) : from.codePointAt(0);
  const last = numeric ? Number(to) : to.codePointAt(0);
  if (numeric && !(Number.isSafeInteger(first) && Number.isSafeInteger(last))) return null;
  const count = Math.floor(Math.abs(last - first) / stride) + 1;
  if (!(count <= limit)) return null;
  const sign = last >= first ? stride : -stride;
  return Array.from({ length: count }, (_, at) => (numeric ? String(first + sign * at) : String.fromCodePoint(first + sign * at)));
}

function optionsOf(atoms, start, group, limit) {
  if (group.commas.length > 0) {
    const cuts = [start, ...group.commas, group.end];
    return cuts.slice(1).map((cut, at) => atoms.slice(cuts[at] + 1, cut));
  }
  const text = atoms.slice(start + 1, group.end).map((atom) => atom.char ?? "\u0000").join("");
  if (!text.includes("..")) return LITERAL_GROUP;
  const sequence = sequenceOf(text, limit);
  return sequence === null ? null : sequence.map(atomsOf);
}

const hasBrace = (atoms) => atoms.some((atom) => atom.char === "{" || atom.char === "}");

function expandAtoms(atoms, limit) {
  for (let start = 0; start < atoms.length; start += 1) {
    if (atoms[start].char !== "{") continue;
    const group = groupAt(atoms, start);
    if (group === null) {
      if (atoms.slice(start + 1).some((atom) => atom.char === "{")) return null;
      continue;
    }
    const options = optionsOf(atoms, start, group, limit);
    if (options === LITERAL_GROUP) {
      if (hasBrace(atoms.slice(start + 1, group.end))) return null;
      start = group.end;
      continue;
    }
    if (options === null) return null;
    const found = [];
    for (const option of options) {
      const rest = expandAtoms([...atoms.slice(0, start), ...option, ...atoms.slice(group.end + 1)], limit);
      if (rest === null) return null;
      found.push(...rest);
      if (found.length > limit) return null;
    }
    return found;
  }
  return [atoms];
}

function held(word) {
  word.flags.unexpandable = true;
  return [word];
}

function retext(word, text) {
  const made = readWord(text, 0).word;
  made.start = word.start;
  made.end = word.end;
  if (UNKNOWN_DIRECTORY.test(text)) made.flags.unexpandable = true;
  return made;
}

export function expandedWords(word, limit = MAX_ALTERNATIVES) {
  const atoms = word.atoms;
  const braced = atoms.some((atom) => atom.char === "{");
  if (!braced && !CURRENT_DIRECTORY.test(word.raw) && !UNKNOWN_DIRECTORY.test(word.raw)) return [word];
  if (word.raw.length > MAX_WORD_LENGTH) return held(word);
  const alternatives = braced ? expandAtoms(atoms, limit) : [atoms];
  if (alternatives === null) return held(word);
  const texts = alternatives.map((alternative) => rawOf(alternative).replace(CURRENT_DIRECTORY, ".")).filter((text) => text !== "");
  if (texts.length === 1 && texts[0] === word.raw) return UNKNOWN_DIRECTORY.test(word.raw) ? held(word) : [word];
  return texts.map((text) => retext(word, text));
}
