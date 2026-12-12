import { readBody } from "./heredoc-body.mjs";
import { charge } from "./scan-budget.mjs";

const ANSI_SIMPLE = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", v: "\v", "\\": "\\", "'": "'", '"': '"', "?": "?" };

const DELIMITER_STOP = new Set([" ", "\t", "\r", "\n", "|", "&", ";", "(", ")", "<", ">"]);

function readDelimiter(text, from) {
  let at = from;
  let value = "";
  let quoted = false;
  while (at < text.length && !DELIMITER_STOP.has(text[at])) {
    const c = text[at];
    if (c === "'" || c === '"') {
      const end = c === "'" ? skipSingle(text, at) : skipDouble(text, at);
      value += text.slice(at + 1, end);
      at = end + 1;
      quoted = true;
    } else if (c === "$" && (text[at + 1] === "'" || text[at + 1] === '"')) {
      at += 1;
    } else if (c === "\\" && at + 1 < text.length) {
      value += text[at + 1];
      at += 2;
      quoted = true;
    } else {
      value += c;
      at += 1;
    }
  }
  return { value, quoted, next: at };
}

function heredocStart(text, at) {
  let from = at + 2;
  const strip = text[from] === "-";
  if (strip) from += 1;
  while (text[from] === " " || text[from] === "\t") from += 1;
  const { value, quoted, next } = readDelimiter(text, from);
  return { delimiter: value, strip, quoted, next };
}

function skipBodies(text, from, pending) {
  let at = from;
  for (const doc of pending) {
    const body = readBody(text, at, doc);
    if (!body.found) return text.length;
    at = Math.min(body.next, text.length);
  }
  return at;
}

const COMMENT_BREAKS = new Set([" ", "\t", "\n", ";", "&", "|", "(", ")", "<", ">"]);

function lineEnd(text, from) {
  const newline = text.indexOf("\n", from);
  return newline < 0 ? text.length : newline;
}

function plainClose(text, from, open = "(", close = ")") {
  let depth = 1;
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === open) depth += 1;
    else if (text[i] === close && (depth -= 1) === 0) return charge(i - from, i);
  }
  return charge(text.length - from, -1);
}

export function matchClose(text, from, open, close, arithmetic = open === "[", trace = null) {
  const comments = open === "(" && !arithmetic;
  let depth = 1;
  let boundary = true;
  const pending = [];
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    const wordStart = boundary;
    boundary = c === "\\" && text[i + 1] === "\n" ? wordStart : COMMENT_BREAKS.has(c);
    const span = c === "(" && comments ? arithmeticCommandEnd(text, i) : -1;
    if (c === "\\") i += 1;
    else if (c === "#" && comments && wordStart) i = lineEnd(text, i) - 1;
    else if (c === "'") i = skipSingle(text, i);
    else if (c === '"') i = skipDouble(text, i);
    else if (c === "`" && open !== "`") i = skipBacktick(text, i);
    else if (c === "$" && text[i + 1] === "[" && !arithmetic) {
      const end = matchClose(text, i + 2, "[", "]");
      if (end >= 0) i = end;
    } else if (span > 0) i = span - 1;
    else if (c === "<" && text[i + 1] === "<" && !arithmetic) {
      if (text[i + 2] === "<") i += 2;
      else {
        const doc = heredocStart(text, i);
        if (doc.delimiter !== "") pending.push(doc);
        i = Math.max(i + 1, doc.next - 1);
      }
    } else if (c === "\n" && pending.length > 0) {
      i = skipBodies(text, i + 1, pending.splice(0)) - 1;
    } else if (c === open && open !== close) depth += 1;
    else if (c === close && (depth -= 1) === 0) return charge(i - from, i);
    else if (trace !== null && c === "c" && wordStart && text.startsWith("case", i) && /\s/.test(text[i + 4] ?? "")) trace.unsure = true;
  }
  return charge(text.length - from, -1);
}

export function skipSingle(text, at) {
  const end = text.indexOf("'", at + 1);
  return end < 0 ? text.length : end;
}

export function skipDouble(text, at) {
  for (let i = at + 1; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === '"') return i;
    else if (text[i] === "$") {
      const paren = parenAfterDollar(text, i);
      if (paren >= 0) {
        const end = dollarParen(text, i, paren).end;
        if (end < 0) return text.length;
        i = end;
      }
    } else if (text[i] === "`") i = skipBacktick(text, i);
  }
  return text.length;
}

export function skipBacktick(text, at) {
  for (let i = at + 1; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === "`") return i;
  }
  return text.length;
}

export function decodeAnsi(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] !== "\\") {
      out += raw[i];
      continue;
    }
    const next = raw[i + 1];
    const hex = /^x([0-9a-fA-F]{1,2})/.exec(raw.slice(i + 1));
    const uni = /^[uU]([0-9a-fA-F]{1,8})/.exec(raw.slice(i + 1));
    const oct = /^([0-7]{1,3})/.exec(raw.slice(i + 1));
    if (hex) {
      out += String.fromCharCode(parseInt(hex[1], 16));
      i += hex[0].length;
    } else if (uni) {
      out += String.fromCodePoint(Math.min(parseInt(uni[1], 16), 0x10ffff));
      i += uni[0].length;
    } else if (oct) {
      out += String.fromCharCode(parseInt(oct[1], 8) & 255);
      i += oct[0].length;
    } else if (next in ANSI_SIMPLE) {
      out += ANSI_SIMPLE[next];
      i += 1;
    } else if (next === undefined) {
      out += "\\";
    } else {
      out += `\\${next}`;
      i += 1;
    }
  }
  return out;
}

export function skipAnsi(text, at) {
  for (let i = at + 1; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === "'") return i;
  }
  return text.length;
}

export function bracketArithmetic(text, at) {
  const open = bracketAfterDollar(text, at);
  const end = matchClose(text, open + 1, "[", "]");
  const stop = end < 0 ? text.length : end;
  const body = { kind: "arith", text: text.slice(open + 1, stop) };
  const exact = open === at + 1 && (end < 0 || plainClose(text, open + 1, "[", "]") === end);
  return { end, stop, sub: exact ? body : { ...body, unsure: true } };
}

const FUNSUB_OPEN = /[ \t\n|]/;
const FUNSUB_CLOSED = /[;&\n][ \t\n]*$|^[ \t\n]*$/;

export function funsubAt(text, at) {
  const open = text[at] === "$" ? braceAfterDollar(text, at) : -1;
  const marker = open < 0 ? -1 : afterContinuations(text, open + 1);
  if (marker < 0 || !FUNSUB_OPEN.test(text[marker] ?? "")) return null;
  const end = matchClose(text, marker, "{", "}");
  const stop = end < 0 ? text.length : end;
  const body = text.slice(text[marker] === "|" ? marker + 1 : marker, stop);
  const sub = { kind: "${", text: body };
  return { end, stop, sub: end >= 0 && FUNSUB_CLOSED.test(body) ? sub : { ...sub, unsure: true } };
}

function dollarSubstitution(text, at, found) {
  const funsub = funsubAt(text, at);
  if (funsub !== null) {
    found.push(funsub.sub);
    return funsub.stop;
  }
  if (parenAfterDollar(text, at) >= 0) {
    const read = dollarParen(text, at);
    found.push(...read.subs);
    return read.stop;
  }
  if (bracketAfterDollar(text, at) < 0) return at;
  const read = bracketArithmetic(text, at);
  found.push(read.sub);
  return read.stop;
}

function substitutionsIn(text, singleQuotes) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "'" && singleQuotes) i = skipSingle(text, i);
    else if (c === '"' && singleQuotes) {
      const end = skipDouble(text, i);
      found.push(...substitutionsIn(text.slice(i + 1, end), false));
      i = end;
    } else if (c === "`") {
      const end = skipBacktick(text, i);
      found.push({ kind: "`", text: backtickText(text.slice(i + 1, end)) });
      i = end;
    } else if (c === "$") i = dollarSubstitution(text, i, found);
  }
  return found;
}

export function nestedSubstitutions(text) {
  return substitutionsIn(text, true);
}

export function bodySubstitutions(text) {
  return substitutionsIn(text, false);
}

export function arithmeticSubstitutions(text) {
  return substitutionsIn(text, false);
}

export function backtickText(raw) {
  return raw.replace(/\\([$`\\])/g, "$1");
}

export function afterContinuations(text, from) {
  let i = from;
  while (text[i] === "\\" && text[i + 1] === "\n") i += 2;
  return i;
}

const openerAfterDollar = (opener) => (text, at) => {
  const i = afterContinuations(text, at + 1);
  return text[i] === opener ? i : -1;
};

export const parenAfterDollar = openerAfterDollar("(");
export const braceAfterDollar = openerAfterDollar("{");
export const bracketAfterDollar = openerAfterDollar("[");

export function commandClose(text, from) {
  const trace = { unsure: false };
  const end = matchClose(text, from, "(", ")", false, trace);
  return { end, unsure: trace.unsure };
}

export function dollarParen(text, at) {
  const paren = parenAfterDollar(text, at);
  const inner = text[paren + 1] === "(" ? matchClose(text, paren + 2, "(", ")", true) : -1;
  const exact = inner >= 0 && text[inner + 1] === ")";
  const agreed = exact && plainClose(text, paren + 2) === inner;
  const command = agreed ? null : commandClose(text, paren + 1);
  const end = agreed ? inner + 1 : command.end;
  const stop = end < 0 ? text.length : end;
  const first = { kind: agreed ? "arith" : "$(", text: text.slice(paren + 1, stop) };
  const readings = exact && !agreed ? [first, { kind: "arith", text: text.slice(paren + 1, inner + 1) }] : [first];
  const unsure = (exact && !agreed) || paren > at + 1 || (command?.unsure ?? false);
  return { end, stop, subs: unsure ? [{ ...first, unsure: true }, ...readings.slice(1)] : readings };
}

export function arithmeticCommand(text, at) {
  if (text[at] !== "(" || text[at + 1] !== "(") return { end: -1, split: false };
  const inner = matchClose(text, at + 2, "(", ")", true);
  if (inner < 0 || text[inner + 1] !== ")") return { end: -1, split: false };
  return { end: inner + 2, split: plainClose(text, at + 2) !== inner };
}

export function arithmeticCommandEnd(text, at) {
  const span = arithmeticCommand(text, at);
  return span.split ? -1 : span.end;
}

export function compoundAssignmentEnd(text, at) {
  const close = matchClose(text, at + 1, "(", ")", true);
  return close < 0 ? -1 : close + 1;
}
