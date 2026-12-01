const ANSI_SIMPLE = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", v: "\v", "\\": "\\", "'": "'", '"': '"', "?": "?" };

const DELIMITER_STOP = new Set([" ", "\t", "\r", "\n", "|", "&", ";", "(", ")", "<", ">"]);

function readDelimiter(text, from) {
  let at = from;
  let value = "";
  while (at < text.length && !DELIMITER_STOP.has(text[at])) {
    const c = text[at];
    if (c === "'" || c === '"') {
      const end = c === "'" ? skipSingle(text, at) : skipDouble(text, at);
      value += text.slice(at + 1, end);
      at = end + 1;
    } else if (c === "\\" && at + 1 < text.length) {
      value += text[at + 1];
      at += 2;
    } else {
      value += c;
      at += 1;
    }
  }
  return { value, next: at };
}

function heredocStart(text, at) {
  let from = at + 2;
  const strip = text[from] === "-";
  if (strip) from += 1;
  while (text[from] === " " || text[from] === "\t") from += 1;
  const { value, next } = readDelimiter(text, from);
  return { delimiter: value, strip, next };
}

function skipBodies(text, from, pending) {
  let at = from;
  for (const doc of pending) {
    let found = false;
    while (at < text.length && !found) {
      const nl = text.indexOf("\n", at);
      const line = text.slice(at, nl < 0 ? text.length : nl);
      at = nl < 0 ? text.length : nl + 1;
      found = (doc.strip ? line.replace(/^\t+/, "") : line) === doc.delimiter;
    }
    if (!found) return text.length;
  }
  return at;
}

export function matchClose(text, from, open, close) {
  let depth = 1;
  const pending = [];
  const arithmetic = open === "(" && text[from] === "(";
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "'") i = skipSingle(text, i);
    else if (c === '"') i = skipDouble(text, i);
    else if (c === "`" && open !== "`") i = skipBacktick(text, i);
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
      const end = matchClose(text, i + 2, "(", ")");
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

export function nestedSubstitutions(text) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "'") i = skipSingle(text, i);
    else if (c === "`") {
      const end = skipBacktick(text, i);
      found.push({ kind: "`", text: text.slice(i + 1, end) });
      i = end;
    } else if (c === "$" && text[i + 1] === "(") {
      const end = matchClose(text, i + 2, "(", ")");
      const stop = end < 0 ? text.length : end;
      found.push({ kind: text[i + 2] === "(" ? "arith" : "$(", text: text.slice(i + 2, stop) });
      i = stop;
    }
  }
  return found;
}
