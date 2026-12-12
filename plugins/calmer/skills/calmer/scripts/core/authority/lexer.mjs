import { readBody } from "./heredoc-body.mjs";
import { arithmeticCommand, bodySubstitutions, compoundAssignmentEnd } from "./scan.mjs";
import { readProcessSubstitution, readWord, Word } from "./words.mjs";

const BLANKS = new Set([" ", "\t", "\r"]);
const OPERATORS = ["<<<", "<<-", "&>>", ">>!", ">>", "<<", "<&", "<>", ">&", ">|", ">!", "&>", "&&", "||", "|&", ";;", ";", "|", "&", "(", ")", "<", ">"];
const COMMENT_BEFORE = /[\s;&|()]/;
const ASSIGNMENT_TARGET = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=$/;

function literalWord(text, start, end) {
  const word = new Word();
  word.parts.push({ kind: "bare", text: text.slice(start, end), from: start, to: end });
  word.start = start;
  word.end = end;
  word.raw = text.slice(start, end);
  return word;
}

function readOperator(text, at) {
  return OPERATORS.find((op) => text.startsWith(op, at)) ?? text[at];
}

function skipBlanks(text, at) {
  let i = at;
  while (BLANKS.has(text[i])) i += 1;
  return i;
}

function readHeredocBody(text, from, pending) {
  let i = from;
  const bodies = [];
  for (const doc of pending) {
    const bodyStart = Math.min(i, text.length);
    const read = readBody(text, i, doc);
    const body = read.lines.join("\n");
    const to = Math.max(bodyStart, read.bodyEnd - (read.found && read.bodyEnd > bodyStart ? 1 : 0));
    bodies.push({ ...doc, body, closed: read.found, from: bodyStart, to, end: read.end, subs: doc.quoted ? [] : bodySubstitutions(body) });
    i = read.next;
  }
  return { bodies, next: Math.min(i, text.length) };
}

function operatorToken(text, at, tokens) {
  const op = readOperator(text, at);
  const token = { type: "op", op, start: at, end: at + op.length };
  const before = tokens[tokens.length - 1];
  if ((op[0] === "<" || op[0] === ">") && before?.type === "word" && before.end === at && /^\d+$/.test(before.value)) {
    tokens.pop();
    token.fd = before.value;
    token.start = before.start;
  }
  return token;
}

function firstTokenFrom(tokens, from) {
  let low = 0;
  let high = tokens.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (tokens[middle].start < from) low = middle + 1;
    else high = middle;
  }
  return low;
}

function quotedArithmetic(text, tokens, span) {
  if (span.split) return [{ kind: "arith", text: text.slice(span.from, span.to), unsure: true }];
  const found = [];
  for (let i = firstTokenFrom(tokens, span.from); i < tokens.length && tokens[i].start < span.to; i += 1) {
    if (tokens[i].type !== "word" || tokens[i].end > span.to) continue;
    for (const part of tokens[i].parts) if (part.kind === "single" || part.kind === "ansi") found.push({ kind: "arith", text: text.slice(part.from, part.to) });
  }
  return found;
}

export function lex(text) {
  const tokens = [];
  const heredocs = [];
  const markers = new Set();
  const pending = [];
  let unbalanced = false;
  let i = 0;
  let plainUntil = 0;
  const spans = [];
  while (i < text.length) {
    const c = text[i];
    if (BLANKS.has(c)) {
      i += 1;
    } else if (c === "\\" && text[i + 1] === "\n") {
      markers.add("\\\n");
      i += 2;
    } else if (c === "#" && (i === 0 || COMMENT_BEFORE.test(text[i - 1]))) {
      const nl = text.indexOf("\n", i);
      i = nl < 0 ? text.length : nl;
    } else if (c === "\n") {
      tokens.push({ type: "op", op: "\n", start: i, end: i + 1 });
      i += 1;
      if (pending.length > 0) {
        const done = readHeredocBody(text, i, pending.splice(0));
        for (const body of done.bodies) heredocs.push(body);
        i = done.next;
      }
    } else if ((c === "<" || c === ">" || c === "=") && text[i + 1] === "(") {
      const done = readProcessSubstitution(text, i);
      tokens.push(done.word);
      unbalanced = unbalanced || !done.closed;
      i = done.next;
    } else if (c === "|" || c === "&" || c === ";" || c === "(" || c === ")" || c === "<" || c === ">") {
      if (c === "(") {
        const span = arithmeticCommand(text, i);
        if (span.end > 0) spans.push({ from: i + 2, to: span.end - 2, split: span.split });
        if (!span.split) plainUntil = Math.max(plainUntil, span.end);
      }
      const token = operatorToken(text, i, tokens);
      const shift = (token.op === "<<" || token.op === "<<-") && token.start < plainUntil;
      tokens.push(shift ? literalWord(text, token.start, token.end) : token);
      i = token.end;
      if (!shift && (token.op === "<<" || token.op === "<<-")) {
        const at = skipBlanks(text, i);
        const done = readWord(text, at);
        if (done.next > at) {
          pending.push({ delimiter: done.word.value, strip: token.op === "<<-", quoted: done.word.quoted, tokenIndex: tokens.length - 1 });
          tokens.push(done.word);
          unbalanced = unbalanced || !done.closed;
          i = done.next;
        }
      }
    } else {
      const done = readWord(text, i);
      tokens.push(done.word);
      unbalanced = unbalanced || !done.closed;
      i = done.next;
      if (text[i] === "(" && ASSIGNMENT_TARGET.test(done.word.raw)) plainUntil = Math.max(plainUntil, compoundAssignmentEnd(text, i));
    }
  }
  for (const doc of pending) heredocs.push({ ...doc, body: "", closed: false, from: text.length, to: text.length, end: text.length, subs: [] });
  return { tokens, heredocs, markers, unbalanced, arithmetic: spans.flatMap((span) => quotedArithmetic(text, tokens, span)) };
}
