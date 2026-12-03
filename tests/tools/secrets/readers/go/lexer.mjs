const SIMPLE_ESCAPES = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", '"': '"' };
const IDENTIFIER = /[\p{L}_][\p{L}\p{N}_]*/uy;
const NUMBER = /[0-9][0-9A-Za-z_.]*/y;
const RUNE = /'(?:\\[^'\n]+|[^'\\\n])'/y;
const MAX_CODE_POINT = 0x10ffff;

function hexValue(text, at, digits) {
  const slice = text.slice(at, at + digits);
  return slice.length === digits && /^[0-9a-fA-F]+$/.test(slice) ? Number.parseInt(slice, 16) : null;
}

function escapeAt(text, at) {
  const kind = text[at];
  if (Object.hasOwn(SIMPLE_ESCAPES, kind)) return { value: SIMPLE_ESCAPES[kind], next: at + 1 };
  const widths = { x: 2, u: 4, U: 8 };
  if (Object.hasOwn(widths, kind)) {
    const code = hexValue(text, at + 1, widths[kind]);
    const valid = code !== null && code <= MAX_CODE_POINT && (kind !== "x" || code < 0x80) && !(code >= 0xd800 && code <= 0xdfff);
    return valid ? { value: String.fromCodePoint(code), next: at + 1 + widths[kind] } : null;
  }
  if (/[0-7]/.test(kind ?? "")) {
    const digits = text.slice(at, at + 3);
    const code = /^[0-7]{3}$/.test(digits) ? Number.parseInt(digits, 8) : null;
    return code !== null && code < 0x80 ? { value: String.fromCodePoint(code), next: at + 3 } : null;
  }
  return null;
}

function readInterpreted(text, start) {
  let value = "";
  let at = start + 1;
  let valid = true;
  while (at < text.length && text[at] !== '"' && text[at] !== "\n") {
    if (text[at] !== "\\") {
      value += text[at];
      at += 1;
      continue;
    }
    const escape = escapeAt(text, at + 1);
    if (escape === null) {
      valid = false;
      at += 2;
    } else {
      value += escape.value;
      at = escape.next;
    }
  }
  if (text[at] !== '"') return { value: null, next: at };
  return { value: valid ? value : null, next: at + 1 };
}

function readRaw(text, start) {
  const end = text.indexOf("`", start + 1);
  if (end === -1) return { value: null, next: text.length };
  return { value: text.slice(start + 1, end).replaceAll("\r", ""), next: end + 1 };
}

function sticky(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.exec(text)?.[0] ?? null;
}

function skipTrivia(text, at) {
  if (text[at] === "/" && text[at + 1] === "/") {
    const end = text.indexOf("\n", at);
    return end === -1 ? text.length : end;
  }
  if (text[at] === "/" && text[at + 1] === "*") {
    const end = text.indexOf("*/", at + 2);
    return end === -1 ? text.length : end + 2;
  }
  return at;
}

export function tokenize(text) {
  const tokens = [];
  let at = 0;
  while (at < text.length) {
    const ch = text[at];
    const skipped = skipTrivia(text, at);
    if (skipped !== at) at = skipped;
    else if (/\s/.test(ch)) at += 1;
    else if (ch === '"' || ch === "`") {
      const { value, next } = ch === '"' ? readInterpreted(text, at) : readRaw(text, at);
      tokens.push({ type: "string", value });
      at = next;
    } else {
      const word = sticky(IDENTIFIER, text, at);
      const number = word === null ? sticky(NUMBER, text, at) : null;
      const rune = word === null && number === null && ch === "'" ? sticky(RUNE, text, at) : null;
      const lexeme = word ?? number ?? rune;
      if (lexeme !== null) tokens.push({ type: word === null ? "other" : "ident", value: lexeme });
      else tokens.push({ type: "punct", value: ch });
      at += lexeme === null ? 1 : lexeme.length;
    }
  }
  return tokens;
}

export const isPunct = (token, value) => token?.type === "punct" && token.value === value;
export const isIdent = (token, value) => token?.type === "ident" && (value === undefined || token.value === value);

export function assertGoSource(tokens) {
  if (!isIdent(tokens[0], "package") || !isIdent(tokens[1])) throw new Error("not a Go source file: no package clause");
}

export function stringExpression(tokens, from) {
  if (tokens[from]?.type !== "string" || tokens[from].value === null) return null;
  let value = tokens[from].value;
  let next = from + 1;
  while (isPunct(tokens[next], "+") && tokens[next + 1]?.type === "string") {
    if (tokens[next + 1].value === null) return null;
    value += tokens[next + 1].value;
    next += 2;
  }
  return { value, next };
}

export function callLiteral(tokens, openIndex) {
  if (!isPunct(tokens[openIndex], "(")) return null;
  const expression = stringExpression(tokens, openIndex + 1);
  if (expression === null) return null;
  let close = expression.next;
  if (isPunct(tokens[close], ",")) close += 1;
  return isPunct(tokens[close], ")") ? { value: expression.value, next: close + 1 } : null;
}
