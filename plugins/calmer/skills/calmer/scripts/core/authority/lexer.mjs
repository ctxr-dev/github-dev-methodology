import { decodeAnsi, matchClose, skipAnsi, skipBacktick, skipSingle } from "./scan.mjs";

const BLANKS = new Set([" ", "\t", "\r"]);
const WORD_ENDS = new Set([" ", "\t", "\r", "\n", "|", "&", ";", "(", ")", "<", ">"]);
const ESCAPES_IN_DOUBLE = new Set(['"', "\\", "$", "`"]);

class Word {
  constructor() {
    this.type = "word";
    this.parts = [];
    this.subs = [];
    this.flags = { dollar: false, backtick: false, backslash: false, glob: false, brace: false };
  }

  get value() {
    return this.parts.map((part) => part.text).join("");
  }

  get bareOnly() {
    return this.parts.every((part) => part.kind === "bare");
  }
}

function readDouble(text, at, word) {
  let raw = "";
  let i = at + 1;
  while (i < text.length && text[i] !== '"') {
    const c = text[i];
    if (c === "\\" && i + 1 < text.length) {
      const next = text[i + 1];
      raw += ESCAPES_IN_DOUBLE.has(next) ? next : next === "\n" ? "" : `\\${next}`;
      i += 2;
    } else if (c === "$" && text[i + 1] === "(") {
      const end = matchClose(text, i + 2, "(", ")");
      const stop = end < 0 ? text.length : end;
      word.subs.push({ kind: text[i + 2] === "(" ? "arith" : "$(", text: text.slice(i + 2, stop) });
      raw += text.slice(i, stop + 1);
      i = stop + 1;
    } else if (c === "`") {
      const end = skipBacktick(text, i);
      word.subs.push({ kind: "`", text: text.slice(i + 1, end) });
      raw += text.slice(i, end + 1);
      i = end + 1;
    } else {
      raw += c;
      i += 1;
    }
  }
  word.parts.push({ kind: "double", text: raw, hasDollar: /\$|`/.test(raw) });
  return { next: i + 1, closed: i < text.length };
}

function readSubstitution(text, at, word) {
  const arith = text[at + 2] === "(";
  const end = matchClose(text, at + 2, "(", ")");
  const stop = end < 0 ? text.length : end;
  word.subs.push({ kind: arith ? "arith" : "$(", text: text.slice(at + 2, stop) });
  word.parts.push({ kind: "bare", text: text.slice(at, stop + 1), live: true });
  word.flags.dollar = true;
  return { next: stop + 1, closed: end >= 0 };
}

function readParam(text, at, word) {
  const end = matchClose(text, at + 2, "{", "}");
  const stop = end < 0 ? text.length : end;
  word.parts.push({ kind: "bare", text: text.slice(at, stop + 1), live: true, param: true });
  word.flags.dollar = true;
  return { next: stop + 1, closed: end >= 0 };
}

function readWord(text, at, tokens) {
  const word = new Word();
  let i = at;
  let closed = true;
  const bare = (c) => {
    const last = word.parts[word.parts.length - 1];
    if (last?.kind === "bare" && !last.live) last.text += c;
    else word.parts.push({ kind: "bare", text: c });
  };
  while (i < text.length && !WORD_ENDS.has(text[i])) {
    const c = text[i];
    if (c === "\\") {
      if (text[i + 1] === "\n") {
        word.flags.continuation = true;
        i += 2;
      } else {
        word.flags.backslash = true;
        bare(text[i + 1] ?? "");
        i += 2;
      }
    } else if (c === "'") {
      const end = skipSingle(text, i);
      closed = closed && end < text.length;
      word.parts.push({ kind: "single", text: text.slice(i + 1, end) });
      i = end + 1;
    } else if (c === '"') {
      const done = readDouble(text, i, word);
      closed = closed && done.closed;
      i = done.next;
    } else if (c === "$" && text[i + 1] === "'") {
      const end = skipAnsi(text, i + 1);
      closed = closed && end < text.length;
      word.parts.push({ kind: "ansi", text: decodeAnsi(text.slice(i + 2, end)) });
      i = end + 1;
    } else if (c === "$" && text[i + 1] === '"') {
      const done = readDouble(text, i + 1, word);
      closed = closed && done.closed;
      i = done.next;
    } else if (c === "$" && text[i + 1] === "(") {
      const done = readSubstitution(text, i, word);
      closed = closed && done.closed;
      i = done.next;
    } else if (c === "$" && text[i + 1] === "{") {
      const done = readParam(text, i, word);
      closed = closed && done.closed;
      i = done.next;
    } else if (c === "`") {
      const end = skipBacktick(text, i);
      closed = closed && end < text.length;
      word.subs.push({ kind: "`", text: text.slice(i + 1, end) });
      word.parts.push({ kind: "bare", text: text.slice(i, end + 1), live: true });
      word.flags.backtick = true;
      i = end + 1;
    } else {
      if (c === "$") word.flags.dollar = true;
      if (c === "*" || c === "?" || c === "[") word.flags.glob = true;
      if (c === "{" || c === "}") word.flags.brace = true;
      bare(c);
      i += 1;
    }
  }
  tokens.push(word);
  return { next: i, closed };
}

function readProcessSubstitution(text, at, tokens) {
  const end = matchClose(text, at + 2, "(", ")");
  const stop = end < 0 ? text.length : end;
  const word = new Word();
  word.parts.push({ kind: "bare", text: text.slice(at, stop + 1), live: true });
  word.subs.push({ kind: text[at] === "<" ? "<(" : ">(", text: text.slice(at + 2, stop) });
  word.flags.dollar = true;
  tokens.push(word);
  return { next: stop + 1, closed: end >= 0 };
}

const OPERATORS = ["<<<", "<<-", "&>>", ">>", "<<", "<&", "<>", ">&", ">|", "&>", "&&", "||", "|&", ";;", ";", "|", "&", "(", ")", "<", ">"];

function readOperator(text, at) {
  return OPERATORS.find((op) => text.startsWith(op, at)) ?? text[at];
}

function readHeredocBody(text, from, pending) {
  let i = from;
  const bodies = [];
  for (const doc of pending) {
    const lines = [];
    let found = false;
    while (i <= text.length && !found) {
      const nl = text.indexOf("\n", i);
      const line = text.slice(i, nl < 0 ? text.length : nl);
      i = nl < 0 ? text.length + 1 : nl + 1;
      const compare = doc.strip ? line.replace(/^\t+/, "") : line;
      if (compare === doc.delimiter) found = true;
      else lines.push(line);
      if (nl < 0) break;
    }
    bodies.push({ ...doc, body: lines.join("\n"), closed: found });
  }
  return { bodies, next: Math.min(i, text.length) };
}

export function lex(text) {
  const tokens = [];
  const heredocs = [];
  const markers = new Set();
  const pending = [];
  let unbalanced = false;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (BLANKS.has(c)) {
      i += 1;
    } else if (c === "\\" && text[i + 1] === "\n") {
      markers.add("\\\n");
      i += 2;
    } else if (c === "#" && (i === 0 || /[\s;&|()]/.test(text[i - 1]))) {
      const nl = text.indexOf("\n", i);
      i = nl < 0 ? text.length : nl;
    } else if (c === "\n") {
      tokens.push({ type: "op", op: "\n" });
      i += 1;
      if (pending.length > 0) {
        const done = readHeredocBody(text, i, pending.splice(0));
        for (const body of done.bodies) heredocs.push(body);
        i = done.next;
      }
    } else if ((c === "<" || c === ">") && text[i + 1] === "(") {
      const done = readProcessSubstitution(text, i, tokens);
      unbalanced = unbalanced || !done.closed;
      i = done.next;
    } else if (c === "|" || c === "&" || c === ";" || c === "(" || c === ")" || c === "<" || c === ">") {
      const op = readOperator(text, i);
      const token = { type: "op", op };
      const before = tokens[tokens.length - 1];
      if ((op[0] === "<" || op[0] === ">") && before?.type === "word" && before.end === i && /^\d+$/.test(before.value)) {
        tokens.pop();
        token.fd = before.value;
      }
      tokens.push(token);
      i += op.length;
      if (op === "<<" || op === "<<-") {
        const probe = [];
        const done = readWord(text, skipBlanks(text, i), probe);
        const word = probe[0];
        if (word !== undefined) {
          pending.push({ delimiter: word.value, strip: op === "<<-", quoted: !word.bareOnly, tokenIndex: tokens.length - 1 });
          word.start = skipBlanks(text, i);
          word.end = done.next;
          tokens.push(word);
          i = done.next;
        }
      }
    } else {
      const start = i;
      const done = readWord(text, i, tokens);
      const word = tokens[tokens.length - 1];
      word.start = start;
      word.end = done.next;
      unbalanced = unbalanced || !done.closed;
      i = done.next;
    }
  }
  for (const doc of pending) heredocs.push({ ...doc, body: "", closed: false });
  return { tokens, heredocs, markers, unbalanced };
}

function skipBlanks(text, at) {
  let i = at;
  while (BLANKS.has(text[i])) i += 1;
  return i;
}
