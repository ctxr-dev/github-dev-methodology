import { readBody } from "./heredoc-body.mjs";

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

export function matchClose(text, from, open, close, arithmetic = open === "[") {
  let depth = 1;
  const pending = [];
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "'") i = skipSingle(text, i);
    else if (c === '"') i = skipDouble(text, i);
    else if (c === "`" && open !== "`") i = skipBacktick(text, i);
    else if (c === "$" && text[i + 1] === "[" && !arithmetic) {
      const end = matchClose(text, i + 2, "[", "]");
      if (end >= 0) i = end;
    } else if (c === "(" && open === "(" && !arithmetic && arithmeticCommandEnd(text, i) > 0) i = arithmeticCommandEnd(text, i) - 1;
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
    else if (c === close && (depth -= 1) === 0) return i;
  }
  return -1;
}

export function skipSingle(text, at) {
  const end = text.indexOf("'", at + 1);
  return end < 0 ? text.length : end;
}

export function skipDouble(text, at) {
  for (let i = at + 1; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === '"') return i;
    else if (text[i] === "$" && text[i + 1] === "(") {
      const end = dollarParen(text, i).end;
      if (end < 0) return text.length;
      i = end;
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

function substitutionsIn(text, singleQuotes) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "'" && singleQuotes) i = skipSingle(text, i);
    else if (c === "`") {
      const end = skipBacktick(text, i);
      found.push({ kind: "`", text: backtickText(text.slice(i + 1, end)) });
      i = end;
    } else if (c === "$" && text[i + 1] === "(") {
      const read = dollarParen(text, i);
      found.push({ kind: read.kind, text: read.text });
      i = read.stop;
    }
  }
  return found;
}

export function nestedSubstitutions(text) {
  return substitutionsIn(text, true);
}

export function bodySubstitutions(text) {
  return substitutionsIn(text, false);
}

export function backtickText(raw) {
  return raw.replace(/\\([$`\\])/g, "$1");
}

export function dollarParen(text, at) {
  const inner = text[at + 2] === "(" ? matchClose(text, at + 3, "(", ")", true) : -1;
  const arith = inner >= 0 && text[inner + 1] === ")";
  const end = arith ? inner + 1 : matchClose(text, at + 2, "(", ")", false);
  const stop = end < 0 ? text.length : end;
  return { kind: arith ? "arith" : "$(", text: text.slice(at + 2, stop), end, stop };
}

export function arithmeticCommandEnd(text, at) {
  if (text[at] !== "(" || text[at + 1] !== "(") return -1;
  const inner = matchClose(text, at + 2, "(", ")", true);
  return inner >= 0 && text[inner + 1] === ")" ? inner + 2 : -1;
}

export function compoundAssignmentEnd(text, at) {
  const close = matchClose(text, at + 1, "(", ")", true);
  return close < 0 ? -1 : close + 1;
}
