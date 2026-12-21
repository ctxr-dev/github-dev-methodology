import { classify } from "../text-classes.mjs";

const SENTENCE_BREAK = /(?<=[.!?\u061F\u06D4\u0964\u0965\u1362\u17D4\u17D5\u203D\u2E2E][)"'\]]*)\s+|(?<=[\u3002\uFF01\uFF1F])|\n+/g;
const ABBREVIATIONS = new Set(["e.g.", "i.e.", "vs.", "cf.", "dr.", "mr.", "mrs.", "ms."]);
const ELLIPSIS_END = /\.{3}$/;

const isLetter = (char) => classify(char).startsWith("L");
const isUpperLetter = (char) => classify(char) === "Lu";
const isWordChar = (char) => char !== undefined && (char === "_" || /^[LN]/.test(classify(char)));
const startsLower = (word) => word !== "" && classify(word) === "Ll";
const stripLeadingNonLetters = (word) => [...word].filter((char, at, all) => all.slice(0, at + 1).some(isLetter)).join("");
const runOf = (chars, test) => (chars.findIndex((char) => !test(char)) === -1 ? chars.length : chars.findIndex((char) => !test(char)));

function isInitialism(word) {
  const chars = [...word];
  return chars.length >= 4 && chars.length % 2 === 0 && chars.every((char, at) => (at % 2 === 0 ? isLetter(char) : char === "."));
}

function isChain(segments) {
  return segments.slice(1, -1).some((segment, at) => segment !== "" && [...segment].every(isWordChar) && isWordChar([...segments[at]].at(-1)) && isWordChar([...segments[at + 2]][0]));
}

function isCall(segment) {
  const chars = [...segment];
  return chars.length > 0 && isUpperLetter(chars[0]) && chars[1 + runOf(chars.slice(1), isWordChar)] === "(";
}

function isAcronym(segment) {
  const chars = [...segment];
  const run = runOf(chars, isUpperLetter);
  return run >= 2 && !isWordChar(chars[run]);
}

function continuesSentence(before, after) {
  const word = stripLeadingNonLetters((/\S+$/.exec(before) ?? [""])[0]);
  if (ABBREVIATIONS.has(word.toLowerCase())) return true;
  const next = /^\S+/.exec(after)?.[0] ?? "";
  return startsLower(next) && (isInitialism(word) || ELLIPSIS_END.test(word));
}

function splitStops(text) {
  const pieces = [];
  let start = 0;
  for (const match of text.matchAll(SENTENCE_BREAK)) {
    const end = match.index + match[0].length;
    if (!match[0].includes("\n") && continuesSentence(text.slice(start, match.index), text.slice(end))) continue;
    pieces.push(text.slice(start, match.index));
    start = end;
  }
  pieces.push(text.slice(start));
  return pieces;
}

function tokenAround(chars, at) {
  let from = at;
  while (from > 0 && !/\s/.test(chars[from - 1])) from -= 1;
  let to = at + 1;
  while (to < chars.length && !/\s/.test(chars[to])) to += 1;
  return chars.slice(from, to).join("");
}

function isDottedName(token) {
  const segments = token.split(".");
  return isChain(segments) || segments.slice(1).some(isCall) || segments.slice(1).some(isAcronym);
}

function splitGlued(piece) {
  const chars = [...piece];
  const parts = [];
  let start = 0;
  for (let at = 2; at < chars.length - 1; at += 1) {
    const glued = ".!?".includes(chars[at]) && isUpperLetter(chars[at + 1]) && isLetter(chars[at - 1]) && isLetter(chars[at - 2]);
    if (!glued || isDottedName(tokenAround(chars, at))) continue;
    parts.push(chars.slice(start, at + 1).join(""));
    start = at + 1;
  }
  parts.push(chars.slice(start).join(""));
  return parts;
}

export const sentencesOf = (text) => splitStops(text).flatMap(splitGlued).map((sentence) => sentence.trim()).filter((sentence) => sentence !== "");
