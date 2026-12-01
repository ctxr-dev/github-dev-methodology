const ANSI_SIMPLE = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", v: "\v", "\\": "\\", "'": "'", '"': '"', "?": "?" };

export function matchClose(text, from, open, close) {
  let depth = 1;
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (c === "\\") i += 1;
    else if (c === "'") i = skipSingle(text, i);
    else if (c === '"') i = skipDouble(text, i);
    else if (c === "`" && open !== "`") i = skipBacktick(text, i);
    else if (c === open && open !== close) depth += 1;
    else if (c === close && (depth -= 1) === 0) return i;
    if (i < 0) return -1;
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
