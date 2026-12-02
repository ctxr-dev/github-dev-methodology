const SIMPLE_ESCAPES = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", a: "\x07", 0: "\0" };
const ESCAPE = /^\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|x[0-9a-fA-F]{1,4}|[\s\S])/;
const TWO_CHARACTER_PUNCT = new Set(["==", "=>", "!=", "<=", ">=", "+=", "-=", "??", "&&", "||"]);

function cookEscape(escape) {
  const kind = escape[1];
  if (kind === "u" || kind === "U" || kind === "x") return String.fromCodePoint(Number.parseInt(escape.slice(2), 16));
  return Object.hasOwn(SIMPLE_ESCAPES, kind) ? SIMPLE_ESCAPES[kind] : kind;
}

function skipQuoted(src, at) {
  let cursor = at + 1;
  while (cursor < src.length && src[cursor] !== src[at]) cursor += src[cursor] === "\\" ? 2 : 1;
  return cursor + 1;
}

function expressionEnd(src, from) {
  let depth = 1;
  let at = from;
  while (at < src.length && depth > 0) {
    if (src[at] === '"') at = skipQuoted(src, at);
    else {
      if (src[at] === "{") depth += 1;
      if (src[at] === "}") depth -= 1;
      at += 1;
    }
  }
  return at;
}

function readString(src, start, { verbatim, interpolated }) {
  const parts = [];
  let text = "";
  let at = start;
  while (at < src.length) {
    const ch = src[at];
    if (ch === '"') {
      if (!(verbatim && src[at + 1] === '"')) break;
      text += '"';
      at += 2;
    } else if (ch === "\\" && !verbatim) {
      const escape = ESCAPE.exec(src.slice(at, at + 10))[0];
      text += cookEscape(escape);
      at += escape.length;
    } else if (interpolated && (ch === "{" || ch === "}") && src[at + 1] === ch) {
      text += ch;
      at += 2;
    } else if (interpolated && ch === "{") {
      const end = expressionEnd(src, at + 1);
      parts.push({ text }, { expr: src.slice(at + 1, end - 1) });
      text = "";
      at = end;
    } else {
      text += ch;
      at += 1;
    }
  }
  parts.push({ text });
  return { parts, end: at + 1 };
}

function readRawString(src, start) {
  const quotes = /^"+/.exec(src.slice(start))[0].length;
  const fence = '"'.repeat(quotes);
  const close = src.indexOf(fence, start + quotes);
  const end = close === -1 ? src.length : close;
  return { parts: [{ text: src.slice(start + quotes, end).trim() }], end: end + quotes };
}

function stringAt(src, at) {
  let cursor = at;
  const flags = { verbatim: false, interpolated: false };
  while (cursor - at < 3 && (src[cursor] === "$" || src[cursor] === "@")) {
    if (src[cursor] === "$") flags.interpolated = true;
    else flags.verbatim = true;
    cursor += 1;
  }
  if (src[cursor] !== '"') return null;
  if (src.startsWith('"""', cursor)) return readRawString(src, cursor);
  return readString(src, cursor + 1, flags);
}

function isLineStart(src, at) {
  const lineBreak = src.lastIndexOf("\n", at - 1);
  return /^[ \t]*$/.test(src.slice(lineBreak + 1, at));
}

export function tokenize(source) {
  const src = source.replace(/^\uFEFF/, "");
  const tokens = [];
  let at = 0;
  while (at < src.length) {
    const ch = src[at];
    const next = src[at + 1];
    const string = ch === "$" || ch === "@" || ch === '"' ? stringAt(src, at) : null;
    if (/\s/.test(ch)) at += 1;
    else if (string) {
      tokens.push({ type: "string", parts: string.parts });
      at = string.end;
    } else if (ch === "/" && next === "/") {
      const end = src.indexOf("\n", at);
      at = end === -1 ? src.length : end;
    } else if (ch === "/" && next === "*") {
      const end = src.indexOf("*/", at + 2);
      at = end === -1 ? src.length : end + 2;
    } else if (ch === "#" && isLineStart(src, at)) {
      const end = src.indexOf("\n", at);
      at = end === -1 ? src.length : end;
    } else if (ch === "'") {
      tokens.push({ type: "char" });
      at = skipQuoted(src, at);
    } else if (/[A-Za-z_]/.test(ch) || (ch === "@" && /[A-Za-z_]/.test(next ?? ""))) {
      const word = /^@?[A-Za-z_]\w*/.exec(src.slice(at))[0];
      tokens.push({ type: "id", value: word.replace(/^@/, "") });
      at += word.length;
    } else if (/[0-9]/.test(ch)) {
      const word = /^[\w.]+/.exec(src.slice(at))[0];
      tokens.push({ type: "num", value: word });
      at += word.length;
    } else if (TWO_CHARACTER_PUNCT.has(ch + next)) {
      tokens.push({ type: "punct", value: ch + next });
      at += 2;
    } else {
      tokens.push({ type: "punct", value: ch });
      at += 1;
    }
  }
  return tokens;
}
