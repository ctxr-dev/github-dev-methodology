import { charge } from "./scan-budget.mjs";
import { wordsOf } from "./segments.mjs";

const KEYWORDS = new Set(["if", "then", "elif", "else", "fi", "for", "while", "until", "do", "done", "case", "esac", "select", "function"]);
const SINGLE_CHARS = new Set([";", "\n", "(", ")", "`"]);
const WORD_EDGE = /[\s;&|()]/;

function standsAlone(blanked, i) {
  const before = blanked[i - 1];
  const next = blanked[i + 1];
  return (before === undefined || WORD_EDGE.test(before)) && (next === undefined || WORD_EDGE.test(next));
}

function quotedSpans(segments) {
  const spans = [];
  for (const segment of segments) {
    for (const word of wordsOf(segment)) {
      for (const part of word.parts) if ((part.kind === "single" || part.kind === "ansi") && part.to > part.from) spans.push({ from: part.from, to: part.to });
    }
  }
  return spans;
}

function messageSpans(segments) {
  const spans = [];
  for (const segment of segments) {
    for (const command of segment.commands) for (const option of command.options) if (option.data) spans.push(option.span);
  }
  return spans;
}

export function blankText(text, segments) {
  const chars = [...text];
  for (const span of [...quotedSpans(segments), ...messageSpans(segments)]) {
    for (let i = span.from; i < span.to && i < chars.length; i += 1) chars[i] = " ";
  }
  return chars.join("");
}

function scanCharacters(blanked) {
  const forms = new Set();
  for (let i = 0; i < blanked.length; i += 1) {
    const c = blanked[i];
    const next = blanked[i + 1];
    const before = blanked[i - 1];
    if (c === "\\") {
      if (next === "\n") forms.add("\\\n");
      i += 1;
    } else if (c === "&") {
      if (next === "&") {
        forms.add("&&");
        i += 1;
      } else if (before !== ">" && before !== "<" && next !== ">") forms.add("&");
    } else if (c === "|") {
      if (next === "|") {
        forms.add("||");
        i += 1;
      } else if (before !== ">") forms.add("|");
    } else if (c === "$" && (next === "(" || next === "{")) {
      forms.add(`$${next}`);
      i += 1;
    } else if (SINGLE_CHARS.has(c) || ((c === "{" || c === "}") && standsAlone(blanked, i))) forms.add(c);
  }
  return forms;
}

export function groupingForms(blanked, segments) {
  const forms = scanCharacters(blanked.trim());
  for (const segment of segments) {
    for (const word of [...segment.prefix, segment.program?.dynamic === false ? segment.program.name : ""]) if (KEYWORDS.has(word)) forms.add(word);
  }
  return [...forms];
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SCAN_BLOCK = 64;

const scanCost = (text) => Math.ceil(text.length / SCAN_BLOCK);

function rowMatches(row, text) {
  charge(scanCost(text));
  if (row instanceof RegExp) return new RegExp(row.source, row.flags.replace(/[gy]/g, "")).test(text);
  return typeof row === "function" ? row(text) === true : text.includes(String(row));
}

function wordMatches(word, text) {
  charge(scanCost(text));
  return new RegExp(`(^|[^A-Za-z0-9_./-])${escapeRegExp(word)}($|[^A-Za-z0-9_-])`).test(text);
}

export function holdsSegment(text, { rows = [], words = [] } = {}) {
  return rows.some((row) => rowMatches(row, text)) || words.some((word) => wordMatches(word, text));
}
