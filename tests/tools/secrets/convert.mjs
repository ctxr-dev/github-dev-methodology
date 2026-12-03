export class ConvertError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConvertError";
  }
}

const POSIX = Object.freeze({
  alpha: "a-zA-Z",
  digit: "0-9",
  alnum: "a-zA-Z0-9",
  upper: "A-Z",
  lower: "a-z",
  space: "\\s",
  blank: " \\t",
  punct: "!-\\/:-@\\[-`{-~",
  xdigit: "0-9a-fA-F",
  word: "\\w",
  cntrl: "\\x00-\\x1f\\x7f",
  print: "\\x20-\\x7e",
  graph: "\\x21-\\x7e",
  ascii: "\\x00-\\x7f",
});
const ESCAPES = Object.freeze({
  z: "(?![\\s\\S])",
  Z: "(?=\\n?(?![\\s\\S]))",
  A: "(?<![\\s\\S])",
  h: "[ \\t]",
  H: "[^ \\t]",
  R: "(?:\\r\\n|[\\n\\r])",
  e: "\\x1b",
  a: "\\x07",
});
const CLASS_ESCAPES = Object.freeze({ h: " \\t", e: "\\x1b", a: "\\x07" });
const NOT_PORTABLE = new Set(["G", "K", "X", "C", "<", ">"]);
const SYNTAX = new Set("^$\\.*+?()[]{}|/");
const FLAG_LETTERS = new Set("isxmu");
const LEADING = /^\(\?([a-zA-Z]+(?:-[a-zA-Z]+)?)\)/;
const QUANTIFIER = /^(?:[*+?]|\{\d+(?:,\d*)?\})/;
const UNICODE_NEEDED = /\\[pP](?:\{|[A-Z])|\\x\{|\\u\{/;
const LETTER = /^[A-Za-z]$/;

const refuse = (message) => {
  throw new ConvertError(message);
};
const swapCase = (ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase());
const deeper = (scope) => ({ ...scope, depth: scope.depth + 1 });

function parseFlags(text) {
  const [on, off = ""] = text.split("-");
  for (const letter of on + off) if (!FLAG_LETTERS.has(letter)) refuse(`unsupported inline flag "${letter}"`);
  return { on: new Set(on), off: new Set(off) };
}

function scopeFor(scope, { on, off }) {
  if (on.has("m") || off.has("m")) refuse("a scoped multiline flag");
  if (off.has("i") && scope.global.i) refuse("a scoped (?-i:) inside a case-insensitive pattern");
  const next = deeper(scope);
  if (on.has("i")) next.icase = !scope.global.i;
  if (off.has("i")) next.icase = false;
  if (on.has("s")) next.dotall = true;
  if (off.has("s")) next.dotall = false;
  if (on.has("x")) next.extended = true;
  if (off.has("x")) next.extended = false;
  return next;
}

function dot(scope) {
  if (scope.dotall === scope.global.s) return ".";
  return scope.dotall ? "[\\s\\S]" : "[^\\n\\r\\u2028\\u2029]";
}

function literal(ch, scope) {
  if (scope.icase && LETTER.test(ch)) return `[${ch}${swapCase(ch)}]`;
  if (scope.unicode && "{}]".includes(ch)) return `\\${ch}`;
  return ch;
}

function quoted(src, cur, scope) {
  const end = src.indexOf("\\E", cur.pos);
  const text = end < 0 ? src.slice(cur.pos) : src.slice(cur.pos, end);
  cur.pos = end < 0 ? src.length : end + 2;
  return [...text].map((ch) => (SYNTAX.has(ch) ? `\\${ch}` : literal(ch, scope))).join("");
}

function braced(src, cur) {
  const end = src.indexOf("}", cur.pos);
  const digits = end < 0 ? "" : src.slice(cur.pos + 1, end);
  if (!/^[0-9a-fA-F]{1,6}$/.test(digits)) refuse("a malformed \\x{...} escape");
  cur.pos = end + 1;
  return `\\u{${digits}}`;
}

function longProperty(src, cur, ch) {
  const end = src.indexOf("}", cur.pos);
  const name = end < 0 ? "" : src.slice(cur.pos + 1, end);
  if (!/^[A-Z][A-Za-z_]*$/.test(name)) refuse("a Unicode property name that JavaScript does not take");
  cur.pos = end + 1;
  return `\\${ch}{${name}}`;
}

function escape(src, cur, scope, inClass) {
  const ch = src[cur.pos + 1];
  if (ch === undefined) refuse("a trailing backslash");
  if (NOT_PORTABLE.has(ch)) refuse(`the escape \\${ch} has no JavaScript form`);
  cur.pos += 2;
  const simple = inClass ? CLASS_ESCAPES[ch] : ESCAPES[ch];
  if (simple !== undefined) return simple;
  if (ch === "Q" && !inClass) return quoted(src, cur, scope);
  if (ch === "x" && src[cur.pos] === "{") return braced(src, cur);
  if ((ch === "p" || ch === "P") && /[A-Z]/.test(src[cur.pos] ?? "")) {
    const name = src[cur.pos];
    cur.pos += 1;
    return `\\${ch}{${name}}`;
  }
  if ((ch === "p" || ch === "P") && src[cur.pos] === "{") return longProperty(src, cur, ch);
  if (/[A-Za-z0-9]/.test(ch)) return `\\${ch}`;
  if (scope.unicode && !SYNTAX.has(ch) && !(inClass && ch === "-")) return ch;
  return `\\${ch}`;
}

function classMember(src, cur, scope) {
  const ch = src[cur.pos];
  if (!scope.icase || !LETTER.test(ch)) {
    cur.pos += 1;
    return ch;
  }
  const end = src[cur.pos + 1] === "-" && LETTER.test(src[cur.pos + 2] ?? "") ? src[cur.pos + 2] : null;
  if (end === null) {
    cur.pos += 1;
    return `${ch}${swapCase(ch)}`;
  }
  if ((ch === ch.toLowerCase()) !== (end === end.toLowerCase())) refuse("a mixed-case range under a scoped (?i:)");
  cur.pos += 3;
  return `${ch}-${end}${swapCase(ch)}-${swapCase(end)}`;
}

function charClass(src, cur, scope) {
  let out = "[";
  cur.pos += 1;
  if (src[cur.pos] === "^") {
    out += "^";
    cur.pos += 1;
  }
  if (src[cur.pos] === "]") {
    out += "\\]";
    cur.pos += 1;
  }
  while (cur.pos < src.length && src[cur.pos] !== "]") {
    const ch = src[cur.pos];
    if (ch === "[") {
      const posix = /^\[:(\^?)(\w+):\]/.exec(src.slice(cur.pos));
      if (posix === null) refuse("a nested character class");
      if (posix[1] === "^" || !Object.hasOwn(POSIX, posix[2])) refuse(`the POSIX class [:${posix[1]}${posix[2]}:] is not supported`);
      out += POSIX[posix[2]];
      cur.pos += posix[0].length;
    } else if (ch === "&" && src[cur.pos + 1] === "&") refuse("a class intersection");
    else if (ch === "-" && src[cur.pos + 1] === "[") refuse("a class subtraction");
    else if (ch === "\\") out += escape(src, cur, scope, true);
    else out += classMember(src, cur, scope);
  }
  if (src[cur.pos] !== "]") refuse("an unterminated character class");
  cur.pos += 1;
  return `${out}]`;
}

function capture(src, cur, open, bodyScope) {
  const inner = walk(src, cur, bodyScope);
  if (src[cur.pos] !== ")") refuse("an unbalanced parenthesis");
  cur.pos += 1;
  return `${open}${inner})`;
}

function group(src, cur, scope) {
  const rest = src.slice(cur.pos);
  if (rest.startsWith("(*")) refuse("a backtracking verb");
  if (!rest.startsWith("(?")) {
    cur.pos += 1;
    return capture(src, cur, "(", deeper(scope));
  }
  const named = /^\(\?(?:P<|<(?![=!])|')([A-Za-z_]\w*)[>']/.exec(rest);
  if (named !== null) {
    cur.pos += named[0].length;
    return capture(src, cur, `(?<${named[1]}>`, deeper(scope));
  }
  const backref = /^\(\?P=([A-Za-z_]\w*)\)/.exec(rest);
  if (backref !== null) {
    cur.pos += backref[0].length;
    return `\\k<${backref[1]}>`;
  }
  const plain = /^\(\?(?::|=|!|<=|<!)/.exec(rest);
  if (plain !== null) {
    cur.pos += plain[0].length;
    return capture(src, cur, plain[0], deeper(scope));
  }
  if (rest.startsWith("(?>")) {
    cur.pos += 3;
    return capture(src, cur, "(?:", deeper(scope));
  }
  if (rest.startsWith("(?#")) {
    const end = rest.indexOf(")");
    if (end < 0) refuse("an unterminated comment group");
    cur.pos += end + 1;
    return "";
  }
  const scoped = /^\(\?([a-zA-Z]+(?:-[a-zA-Z]*)?|-[a-zA-Z]+):/.exec(rest);
  if (scoped === null) refuse("an unsupported group");
  cur.pos += scoped[0].length;
  return capture(src, cur, "(?:", scopeFor(scope, parseFlags(scoped[1])));
}

function quantifier(src, cur) {
  const found = QUANTIFIER.exec(src.slice(cur.pos));
  cur.pos += found[0].length;
  if (src[cur.pos] === "?") {
    cur.pos += 1;
    return `${found[0]}?`;
  }
  if (src[cur.pos] === "+") cur.pos += 1;
  return found[0];
}

function walk(src, cur, scope) {
  let out = "";
  while (cur.pos < src.length) {
    const ch = src[cur.pos];
    if (ch === ")") {
      if (scope.depth === 0) refuse("an unbalanced parenthesis");
      return out;
    }
    if (ch === "\\") out += escape(src, cur, scope, false);
    else if (ch === "[") out += charClass(src, cur, scope);
    else if (ch === "(") out += group(src, cur, scope);
    else if (scope.extended && /\s/.test(ch)) cur.pos += 1;
    else if (scope.extended && ch === "#") cur.pos = src.indexOf("\n", cur.pos) < 0 ? src.length : src.indexOf("\n", cur.pos) + 1;
    else if (ch === ".") {
      out += dot(scope);
      cur.pos += 1;
    } else if (QUANTIFIER.test(src.slice(cur.pos))) out += quantifier(src, cur);
    else {
      out += literal(ch, scope);
      cur.pos += 1;
    }
  }
  if (scope.depth > 0) refuse("an unbalanced parenthesis");
  return out;
}

export function convertRegex(input) {
  let source = String(input);
  const global = { i: false, s: false, m: false, x: false };
  for (let found = LEADING.exec(source); found !== null; found = LEADING.exec(source)) {
    for (const letter of parseFlags(found[1]).on) if (letter in global) global[letter] = true;
    source = source.slice(found[0].length);
  }
  const unicode = UNICODE_NEEDED.test(source);
  const scope = { depth: 0, icase: false, dotall: global.s, extended: global.x, global, unicode };
  const regex = walk(source, { pos: 0 }, scope);
  const flags = ["i", "m", "s"].filter((letter) => global[letter]).join("") + (unicode ? "u" : "");
  try {
    new RegExp(regex, `${flags}gd`);
  } catch (error) {
    refuse(`the result does not compile: ${error.message}`);
  }
  return { regex, flags };
}
