import { readProcessSubstitution, readWord } from "./words.mjs";

const BLANKS = new Set([" ", "\t", "\r"]);
const OPERATORS = ["<<<", "<<-", "&>>", ">>!", ">>", "<<", "<&", "<>", ">&", ">|", ">!", "&>", "&&", "||", "|&", ";;", ";", "|", "&", "(", ")", "<", ">"];
const COMMENT_BEFORE = /[\s;&|()]/;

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
    const lines = [];
    let found = false;
    let bodyEnd = bodyStart;
    while (i <= text.length && !found) {
      const nl = text.indexOf("\n", i);
      const line = text.slice(i, nl < 0 ? text.length : nl);
      const compare = doc.strip ? line.replace(/^\t+/, "") : line;
      if (compare === doc.delimiter) {
        found = true;
        bodyEnd = i;
      } else lines.push(line);
      i = nl < 0 ? text.length + 1 : nl + 1;
      if (nl < 0) break;
    }
    if (!found) bodyEnd = text.length;
    bodies.push({ ...doc, body: lines.join("\n"), closed: found, from: bodyStart, to: Math.max(bodyStart, bodyEnd - (found && bodyEnd > bodyStart ? 1 : 0)) });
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
    } else if ((c === "<" || c === ">") && text[i + 1] === "(") {
      const done = readProcessSubstitution(text, i);
      tokens.push(done.word);
      unbalanced = unbalanced || !done.closed;
      i = done.next;
    } else if (c === "|" || c === "&" || c === ";" || c === "(" || c === ")" || c === "<" || c === ">") {
      const token = operatorToken(text, i, tokens);
      tokens.push(token);
      i = token.end;
      if (token.op === "<<" || token.op === "<<-") {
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
    }
  }
  for (const doc of pending) heredocs.push({ ...doc, body: "", closed: false, from: text.length, to: text.length });
  return { tokens, heredocs, markers, unbalanced };
}
