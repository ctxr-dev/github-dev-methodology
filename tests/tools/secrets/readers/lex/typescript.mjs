const REGEX_AFTER_WORDS = new Set(["return", "typeof", "case", "in", "of", "void", "delete", "throw", "new", "else", "do"]);
const REGEX_AFTER_PUNCT = new Set(["(", ",", "=", ":", "[", "{", "}", ";", "!", "&", "|", "?", "+", "-", "*", "%", "<", ">", "~", "^", "=>"]);
const SIMPLE_ESCAPES = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", 0: "\0" };

export class Skip extends Error {}

export function cook(raw) {
  let out = "";
  for (let at = 0; at < raw.length; at += 1) {
    if (raw[at] !== "\\") {
      out += raw[at];
      continue;
    }
    const next = raw[at + 1] ?? "";
    at += 1;
    if (next === "x" && /^[0-9a-fA-F]{2}$/.test(raw.slice(at + 1, at + 3))) {
      out += String.fromCharCode(Number.parseInt(raw.slice(at + 1, at + 3), 16));
      at += 2;
    } else if (next === "u" && raw[at + 1] === "{") {
      const close = raw.indexOf("}", at);
      out += String.fromCodePoint(Number.parseInt(raw.slice(at + 2, close), 16));
      at = close;
    } else if (next === "u" && /^[0-9a-fA-F]{4}$/.test(raw.slice(at + 1, at + 5))) {
      out += String.fromCharCode(Number.parseInt(raw.slice(at + 1, at + 5), 16));
      at += 4;
    } else if (next === "\n") continue;
    else out += Object.hasOwn(SIMPLE_ESCAPES, next) ? SIMPLE_ESCAPES[next] : next;
  }
  return out;
}

function skipQuoted(src, at) {
  const quote = src[at];
  let cursor = at + 1;
  while (cursor < src.length && src[cursor] !== quote) cursor += src[cursor] === "\\" ? 2 : 1;
  return cursor + 1;
}

function expressionEnd(src, from) {
  let depth = 1;
  let at = from;
  while (at < src.length && depth > 0) {
    const ch = src[at];
    if (ch === '"' || ch === "'") at = skipQuoted(src, at);
    else if (ch === "`") at = readTemplate(src, at).end;
    else {
      if (ch === "{") depth += 1;
      if (ch === "}") depth -= 1;
      at += 1;
    }
  }
  return at;
}

function readTemplate(src, start) {
  const parts = [];
  let raw = "";
  let at = start + 1;
  while (at < src.length && src[at] !== "`") {
    if (src[at] === "\\") {
      raw += src.slice(at, at + 2);
      at += 2;
    } else if (src[at] === "$" && src[at + 1] === "{") {
      const end = expressionEnd(src, at + 2);
      parts.push({ raw }, { expr: src.slice(at + 2, end - 1) });
      raw = "";
      at = end;
    } else {
      raw += src[at];
      at += 1;
    }
  }
  parts.push({ raw });
  return { parts, end: at + 1 };
}

function readRegex(src, start) {
  let at = start + 1;
  let inClass = false;
  while (at < src.length && src[at] !== "\n") {
    const ch = src[at];
    if (ch === "\\") at += 1;
    else if (inClass) inClass = ch !== "]";
    else if (ch === "[") inClass = true;
    else if (ch === "/") break;
    at += 1;
  }
  if (src[at] !== "/") return null;
  const source = src.slice(start + 1, at);
  let end = at + 1;
  while (/[a-z]/.test(src[end] ?? "")) end += 1;
  return { source, flags: src.slice(at + 1, end), end };
}

function regexAllowed(last) {
  if (!last) return true;
  if (last.type === "punct") return REGEX_AFTER_PUNCT.has(last.value);
  return last.type === "id" && REGEX_AFTER_WORDS.has(last.value);
}

export function tokenize(src) {
  const tokens = [];
  let at = 0;
  while (at < src.length) {
    const ch = src[at];
    const next = src[at + 1];
    if (/\s/.test(ch)) at += 1;
    else if (ch === "/" && next === "/") {
      const end = src.indexOf("\n", at);
      at = end === -1 ? src.length : end;
    } else if (ch === "/" && next === "*") {
      const end = src.indexOf("*/", at + 2);
      at = end === -1 ? src.length : end + 2;
    } else if (ch === '"' || ch === "'") {
      const end = skipQuoted(src, at);
      tokens.push({ type: "string", value: cook(src.slice(at + 1, end - 1)) });
      at = end;
    } else if (ch === "`") {
      const { parts, end } = readTemplate(src, at);
      tokens.push({ type: "template", parts });
      at = end;
    } else if (ch === "/" && regexAllowed(tokens.at(-1)) && readRegex(src, at)) {
      const { source, flags, end } = readRegex(src, at);
      tokens.push({ type: "regex", source, flags });
      at = end;
    } else if (/[A-Za-z_$]/.test(ch)) {
      const word = /^[\w$]+/.exec(src.slice(at))[0];
      tokens.push({ type: "id", value: word });
      at += word.length;
    } else if (/[0-9]/.test(ch)) {
      const word = /^[\w.]+/.exec(src.slice(at))[0];
      tokens.push({ type: "num", value: word });
      at += word.length;
    } else if (ch === "=" && next === ">") {
      tokens.push({ type: "punct", value: "=>" });
      at += 2;
    } else {
      tokens.push({ type: "punct", value: ch });
      at += 1;
    }
  }
  return tokens;
}

const OPENERS = new Set(["(", "[", "{"]);
const CLOSERS = new Set([")", "]", "}"]);

export const isPunct = (token, value) => token?.type === "punct" && token.value === value;
export const isId = (token, value) => token?.type === "id" && (value === undefined || token.value === value);

export function closeIndex(tokens, open) {
  let depth = 0;
  for (let at = open; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (token.type !== "punct") continue;
    if (OPENERS.has(token.value)) depth += 1;
    else if (CLOSERS.has(token.value)) {
      depth -= 1;
      if (depth === 0) return at;
    }
  }
  throw new Skip("unbalanced brackets");
}

export function splitTop(tokens, separator) {
  const parts = [];
  let depth = 0;
  let from = 0;
  tokens.forEach((token, at) => {
    if (token.type !== "punct") return;
    if (OPENERS.has(token.value)) depth += 1;
    else if (CLOSERS.has(token.value)) depth -= 1;
    else if (token.value === separator && depth === 0) {
      parts.push(tokens.slice(from, at));
      from = at + 1;
    }
  });
  parts.push(tokens.slice(from));
  return parts;
}

export function statementEnd(tokens, from) {
  let depth = 0;
  for (let at = from; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (token.type !== "punct") continue;
    if (OPENERS.has(token.value)) depth += 1;
    else if (CLOSERS.has(token.value)) {
      depth -= 1;
      if (depth < 0) return at;
    } else if (token.value === ";" && depth === 0) return at;
  }
  return tokens.length;
}
