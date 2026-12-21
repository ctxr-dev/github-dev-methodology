import { backtickText, bracketAfterDollar, bracketArithmetic, commandClose, decodeAnsi, dollarParen, funsubAt, matchClose, nestedSubstitutions, parenAfterDollar, skipAnsi, skipBacktick, skipSingle } from "./scan.mjs";

export const WORD_ENDS = new Set([" ", "\t", "\r", "\n", "|", "&", ";", "(", ")", "<", ">"]);
const ESCAPES_IN_DOUBLE = new Set(['"', "\\", "$", "`"]);
const VARIABLE_START = /[A-Za-z_0-9@*#?!$-]/;

export class Word {
  constructor() {
    this.type = "word";
    this.parts = [];
    this.subs = [];
    this.flags = { dollar: false, backtick: false, backslash: false, glob: false, brace: false, param: false, continuation: false };
    this.start = 0;
    this.end = 0;
    this.raw = "";
    this.atoms = [];
  }

  get value() {
    return this.parts.map((part) => part.text).join("");
  }

  get bareOnly() {
    return this.parts.every((part) => part.kind === "bare");
  }

  get quoted() {
    return !this.bareOnly || this.flags.backslash;
  }

  get quotedVariable() {
    return this.parts.some((part) => part.kind === "double" && part.hasDollar);
  }

  get holdsLive() {
    return this.subs.length > 0 || this.flags.param || this.flags.backtick;
  }

  get expands() {
    return this.flags.dollar || this.flags.backtick || this.flags.glob || this.flags.brace || this.holdsLive;
  }

  get unreadable() {
    return this.expands || this.flags.backslash;
  }
}

function readDouble(text, at, word) {
  let raw = "";
  let hasDollar = false;
  let i = at + 1;
  while (i < text.length && text[i] !== '"') {
    const funsub = text[i] === "$" ? funsubAt(text, i) : null;
    const c = text[i];
    if (c === "\\" && i + 1 < text.length) {
      const next = text[i + 1];
      raw += ESCAPES_IN_DOUBLE.has(next) ? next : next === "\n" ? "" : `\\${next}`;
      i += 2;
    } else if (c === "$" && parenAfterDollar(text, i) >= 0) {
      const read = dollarParen(text, i);
      word.subs.push(...read.subs);
      raw += text.slice(i, read.stop + 1);
      hasDollar = true;
      i = read.stop + 1;
    } else if (funsub !== null) {
      word.subs.push(funsub.sub);
      word.flags.param = true;
      raw += text.slice(i, funsub.stop + 1);
      hasDollar = true;
      i = funsub.stop + 1;
    } else if (c === "`") {
      const end = skipBacktick(text, i);
      word.subs.push({ kind: "`", text: backtickText(text.slice(i + 1, end)) });
      raw += text.slice(i, end + 1);
      hasDollar = true;
      i = end + 1;
    } else {
      if (c === "$" && (VARIABLE_START.test(text[i + 1] ?? "") || text[i + 1] === "{")) {
        hasDollar = true;
        if (text[i + 1] === "{") word.flags.param = true;
      }
      raw += c;
      i += 1;
    }
  }
  word.parts.push({ kind: "double", text: raw, hasDollar, from: at + 1, to: i });
  return { next: i + 1, closed: i < text.length };
}

function readSubstitution(text, at, word) {
  const read = dollarParen(text, at);
  word.subs.push(...read.subs);
  word.parts.push({ kind: "bare", text: text.slice(at, read.stop + 1), live: true, from: at, to: read.stop + 1 });
  word.flags.dollar = true;
  return { next: read.stop + 1, closed: read.end >= 0 };
}

function readBracket(text, at, word) {
  const read = bracketArithmetic(text, at);
  word.subs.push(read.sub);
  word.parts.push({ kind: "bare", text: text.slice(at, read.stop + 1), live: true, from: at, to: read.stop + 1 });
  word.flags.dollar = true;
  return { next: read.stop + 1, closed: read.end >= 0 };
}

function readParam(text, at, word) {
  const funsub = funsubAt(text, at);
  const end = funsub === null ? matchClose(text, at + 2, "{", "}") : funsub.end;
  const stop = end < 0 ? text.length : end;
  for (const sub of funsub === null ? nestedSubstitutions(text.slice(at + 2, stop)) : [funsub.sub]) word.subs.push(sub);
  word.parts.push({ kind: "bare", text: text.slice(at, stop + 1), live: true, param: true, from: at, to: stop + 1 });
  word.flags.dollar = true;
  word.flags.param = true;
  return { next: stop + 1, closed: end >= 0 };
}

function readBacktick(text, at, word) {
  const end = skipBacktick(text, at);
  word.subs.push({ kind: "`", text: backtickText(text.slice(at + 1, end)) });
  word.parts.push({ kind: "bare", text: text.slice(at, end + 1), live: true, from: at, to: end + 1 });
  word.flags.backtick = true;
  return { next: end + 1, closed: end < text.length };
}

export function readWord(text, at) {
  const word = new Word();
  let i = at;
  let closed = true;
  const bare = (c, from, to) => {
    const last = word.parts[word.parts.length - 1];
    if (last?.kind === "bare" && !last.live) {
      last.text += c;
      last.to = to;
    } else word.parts.push({ kind: "bare", text: c, from, to });
  };
  const take = (done) => {
    closed = closed && done.closed;
    i = done.next;
  };
  while (i < text.length && !WORD_ENDS.has(text[i])) {
    const c = text[i];
    const begin = i;
    let plain = null;
    if (c === "\\" && text[i + 1] === "\n") {
      word.flags.continuation = true;
      i += 2;
    } else if (c === "\\") {
      word.flags.backslash = true;
      bare(text[i + 1] ?? "", i, Math.min(i + 2, text.length));
      i += 2;
    } else if (c === "'") {
      const end = skipSingle(text, i);
      closed = closed && end < text.length;
      word.parts.push({ kind: "single", text: text.slice(i + 1, end), from: i + 1, to: end });
      i = end + 1;
    } else if (c === '"') take(readDouble(text, i, word));
    else if (c === "$" && text[i + 1] === "'") {
      const end = skipAnsi(text, i + 1);
      closed = closed && end < text.length;
      word.parts.push({ kind: "ansi", text: decodeAnsi(text.slice(i + 2, end)), from: i + 2, to: end });
      i = end + 1;
    } else if (c === "$" && text[i + 1] === '"') take(readDouble(text, i + 1, word));
    else if (c === "$" && parenAfterDollar(text, i) >= 0) take(readSubstitution(text, i, word));
    else if (c === "$" && text[i + 1] === "{") take(readParam(text, i, word));
    else if (c === "$" && bracketAfterDollar(text, i) >= 0) take(readBracket(text, i, word));
    else if (c === "`") take(readBacktick(text, i, word));
    else {
      if (c === "$") word.flags.dollar = true;
      if (c === "*" || c === "?" || c === "[") word.flags.glob = true;
      if (c === "{" || c === "}") word.flags.brace = true;
      bare(c, i, i + 1);
      plain = c;
      i += 1;
    }
    word.atoms.push({ raw: text.slice(begin, i), char: plain });
  }
  word.start = at;
  word.end = i;
  word.raw = text.slice(at, i);
  return { word, next: i, closed };
}

export function readProcessSubstitution(text, at) {
  const { end, unsure } = commandClose(text, at + 2);
  const stop = end < 0 ? text.length : end;
  const word = new Word();
  word.parts.push({ kind: "bare", text: text.slice(at, stop + 1), live: true, from: at, to: stop + 1 });
  const sub = { kind: `${text[at]}(`, text: text.slice(at + 2, stop) };
  word.subs.push(unsure ? { ...sub, unsure: true } : sub);
  word.flags.dollar = true;
  word.start = at;
  word.end = stop + 1;
  word.raw = text.slice(at, stop + 1);
  return { word, next: stop + 1, closed: end >= 0 };
}

const DYNAMIC_MARK = "\u0000";
const EXPANSION = /\$(?:\{[^}]*\}|[A-Za-z_][A-Za-z0-9_]*|[0-9@*#?!$-])/g;

function maskedPart(part) {
  if (part.live) return DYNAMIC_MARK;
  if (part.kind === "double") return part.hasDollar ? DYNAMIC_MARK : part.text;
  if (part.kind !== "bare") return part.text;
  return part.text.replace(/[$*?[{}]/g, DYNAMIC_MARK);
}

const startsWithEquals = (word, masked) => masked.length > 1 && word.parts[0]?.kind === "bare" && word.parts[0].text.startsWith("=");

export const foldName = (text) => text.toLowerCase().toUpperCase().toLowerCase();

export function programName(word) {
  const masked = word.parts.map(maskedPart).join("");
  const command = startsWithEquals(word, masked) ? masked.slice(1) : masked;
  const tail = foldName(command.slice(command.lastIndexOf("/") + 1));
  return { word, name: tail, dynamic: tail.includes(DYNAMIC_MARK) };
}


export const DYNAMIC = DYNAMIC_MARK;

function maskedWhole(part) {
  return part.kind === "bare" && !part.live ? part.text.replace(EXPANSION, DYNAMIC_MARK).replace(/[$*?[{}]/g, DYNAMIC_MARK) : maskedPart(part);
}

export function maskedValue(word) {
  return word.parts.map(maskedWhole).join("");
}
