export class YamlError extends Error {
  constructor(message, line) {
    super(line === undefined ? message : `line ${line}: ${message}`);
    this.name = "YamlError";
  }
}

const KEY = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s#'"[\]{},&*!|>%@`?:-][^#]*?|[-?:][^\s#][^#]*?)):(?:[ ]+(.*))?$/;
const BLOCK_HEADER = /^([|>])(-?)\s*(?:#.*)?$/;
const INTEGER = /^[-+]?[0-9]+$/;
const DECIMAL = /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?$/;
const INDICATORS = "&*!|>%@`";
const SIMPLE_ESCAPES = {
  0: "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1b",
  " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\x85", _: "\xa0", L: "\u2028", P: "\u2029",
};
const HEX_ESCAPES = { x: 2, u: 4, U: 8 };

const isDash = (text) => /^-(?: |$)/.test(text);

function prepare(text) {
  return text.split(/\r?\n/).map((raw, index) => {
    const body = raw.replace(/^ +/, "");
    const blank = body.trim() === "";
    if (!blank && body.startsWith("\t")) throw new YamlError("a tab cannot indent a line", index + 1);
    return { raw, indent: raw.length - body.length, text: body, blank, comment: body.startsWith("#"), number: index + 1 };
  });
}

function peek(cursor) {
  while (cursor.at < cursor.lines.length && (cursor.lines[cursor.at].blank || cursor.lines[cursor.at].comment)) cursor.at += 1;
  return cursor.lines[cursor.at];
}

function resolvePlain(text) {
  if (text === "" || text === "~" || /^(?:null|Null|NULL)$/.test(text)) return null;
  if (/^(?:true|True|TRUE)$/.test(text)) return true;
  if (/^(?:false|False|FALSE)$/.test(text)) return false;
  return INTEGER.test(text) || DECIMAL.test(text) ? Number(text) : text;
}

function decodeDouble(text, number) {
  let out = "";
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] !== "\\") {
      out += text[at];
      continue;
    }
    const code = text[at + 1];
    if (Object.hasOwn(SIMPLE_ESCAPES, code)) {
      out += SIMPLE_ESCAPES[code];
      at += 1;
    } else if (Object.hasOwn(HEX_ESCAPES, code)) {
      const digits = text.slice(at + 2, at + 2 + HEX_ESCAPES[code]);
      if (digits.length !== HEX_ESCAPES[code] || !/^[0-9a-fA-F]+$/.test(digits)) throw new YamlError("bad hex escape", number);
      out += String.fromCodePoint(Number.parseInt(digits, 16));
      at += 1 + digits.length;
    } else throw new YamlError(`unsupported escape \\${code ?? ""}`, number);
  }
  return out;
}

function readQuoted(text, number) {
  const quote = text[0];
  let at = 1;
  while (at < text.length) {
    if (quote === '"' && text[at] === "\\") at += 2;
    else if (text[at] !== quote) at += 1;
    else if (quote === "'" && text[at + 1] === "'") at += 2;
    else {
      const body = text.slice(1, at);
      return { value: quote === '"' ? decodeDouble(body, number) : body.replaceAll("''", "'"), end: at + 1 };
    }
  }
  throw new YamlError("a quoted scalar must close on its own line", number);
}

function requireEnd(tail, number) {
  const rest = tail.trim();
  if (rest !== "" && !rest.startsWith("#")) throw new YamlError("unexpected text after a value", number);
}

function parseFlowSequence(text, number) {
  const items = [];
  let at = 1;
  const skipSpaces = () => {
    while (text[at] === " ") at += 1;
  };
  for (;;) {
    skipSpaces();
    if (at >= text.length) throw new YamlError("an unclosed flow sequence", number);
    if (text[at] === "]") break;
    if (text[at] === '"' || text[at] === "'") {
      const quoted = readQuoted(text.slice(at), number);
      items.push(quoted.value);
      at += quoted.end;
    } else {
      let end = at;
      while (end < text.length && !",]".includes(text[end])) end += 1;
      const plain = text.slice(at, end).trim();
      if (/[[{]/.test(plain) || INDICATORS.includes(plain[0] ?? "")) throw new YamlError("unsupported flow item", number);
      items.push(resolvePlain(plain));
      at = end;
    }
    skipSpaces();
    if (text[at] === ",") at += 1;
    else if (text[at] !== "]") throw new YamlError("a flow sequence needs commas", number);
  }
  requireEnd(text.slice(at + 1), number);
  return items;
}

function parseInline(text, number) {
  const first = text[0];
  if (first === '"' || first === "'") {
    const quoted = readQuoted(text, number);
    requireEnd(text.slice(quoted.end), number);
    return quoted.value;
  }
  if (first === "[") return parseFlowSequence(text, number);
  if (first === "{" && /^\{\s*\}\s*(?:#.*)?$/.test(text)) return {};
  if (first === "{" || INDICATORS.includes(first)) throw new YamlError(`unsupported scalar start ${first}`, number);
  return resolvePlain(text.replace(/\s+#.*$/, "").trim());
}

function foldLines(lines) {
  let out = "";
  let blanks = 0;
  let previous = null;
  for (const line of lines) {
    if (line === "") {
      blanks += 1;
      continue;
    }
    if (previous === null) out = "\n".repeat(blanks) + line;
    else {
      const indented = /^[ \t]/.test(line) || /^[ \t]/.test(previous);
      const breaks = blanks > 0 ? blanks + (indented ? 1 : 0) : indented ? 1 : 0;
      out += (breaks > 0 ? "\n".repeat(breaks) : " ") + line;
    }
    blanks = 0;
    previous = line;
  }
  return out;
}

function readBlockScalar(cursor, header, parentIndent) {
  const [, style, strip] = BLOCK_HEADER.exec(header);
  const body = [];
  let blockIndent = null;
  while (cursor.at < cursor.lines.length) {
    const line = cursor.lines[cursor.at];
    if (line.blank) body.push(blockIndent === null ? "" : line.raw.slice(blockIndent));
    else if (line.indent <= parentIndent) break;
    else {
      blockIndent ??= line.indent;
      if (line.indent < blockIndent) throw new YamlError("bad block scalar indentation", line.number);
      body.push(line.raw.slice(blockIndent));
    }
    cursor.at += 1;
  }
  while (body.length > 0 && body.at(-1).trim() === "") body.pop();
  if (body.length === 0) return "";
  const text = style === "|" ? body.join("\n") : foldLines(body);
  const atUnterminatedEnd = cursor.unterminated && cursor.at === cursor.lines.length;
  return strip === "-" || atUnterminatedEnd ? text : `${text}\n`;
}

function parseBlockUnder(cursor, parentIndent, parentIsMapping) {
  const line = peek(cursor);
  if (!line) return null;
  const sameIndentSequence = parentIsMapping && line.indent === parentIndent && isDash(line.text);
  return line.indent > parentIndent || sameIndentSequence ? parseBlock(cursor, line.indent) : null;
}

function parseBlock(cursor, indent) {
  const line = peek(cursor);
  if (isDash(line.text)) return parseSequence(cursor, indent);
  if (KEY.test(line.text)) return parseMapping(cursor, indent);
  cursor.at += 1;
  if (/^["'[{]/.test(line.text)) return parseInline(line.text, line.number);
  const parts = [line.text];
  while (cursor.at < cursor.lines.length) {
    const next = cursor.lines[cursor.at];
    if (!next.blank && (next.comment || next.indent < line.indent)) break;
    parts.push(next.text.trim());
    cursor.at += 1;
  }
  while (parts.at(-1) === "") parts.pop();
  return parseInline(foldLines(parts), line.number);
}

function parseValue(cursor, line, rest, indent, parentIsMapping) {
  cursor.at += 1;
  if (rest === "" || rest.startsWith("#")) return parseBlockUnder(cursor, indent, parentIsMapping);
  if (BLOCK_HEADER.test(rest)) return readBlockScalar(cursor, rest, indent);
  return parseInline(rest, line.number);
}

function parseSequence(cursor, indent) {
  const items = [];
  for (;;) {
    const line = peek(cursor);
    if (!line || line.indent < indent || !isDash(line.text) && line.indent === indent) break;
    if (line.indent > indent) throw new YamlError("unexpected indentation", line.number);
    const afterDash = line.text.slice(1);
    const content = afterDash.trimStart();
    const column = indent + 1 + afterDash.length - content.length;
    if (isDash(content) || KEY.test(content)) {
      cursor.lines[cursor.at] = { ...line, indent: column, text: content };
      items.push(parseBlock(cursor, column));
    } else items.push(parseValue(cursor, line, content, indent, false));
  }
  return items;
}

function parseMapping(cursor, indent) {
  const map = {};
  for (;;) {
    const line = peek(cursor);
    if (!line || line.indent < indent) break;
    if (line.indent > indent) throw new YamlError("unexpected indentation", line.number);
    const match = KEY.exec(line.text);
    if (!match) {
      if (isDash(line.text)) break;
      throw new YamlError("expected a mapping key", line.number);
    }
    const key = match[1] !== undefined ? decodeDouble(match[1], line.number) : match[2] !== undefined ? match[2].replaceAll("''", "'") : match[3].trimEnd();
    map[key] = parseValue(cursor, line, (match[4] ?? "").trim(), indent, true);
  }
  return map;
}

function parseCursor(cursor) {
  const first = peek(cursor);
  if (!first) return null;
  const value = parseBlock(cursor, first.indent);
  const extra = peek(cursor);
  if (extra) throw new YamlError("unexpected content", extra.number);
  return value;
}

export function parse(text) {
  return parseCursor({ lines: prepare(text), at: 0, unterminated: !text.endsWith("\n") });
}

function findSequenceStart(lines, key) {
  let from = 0;
  if (key !== undefined) {
    const at = lines.findIndex((line) => {
      const match = line.indent === 0 && !line.comment ? KEY.exec(line.text) : null;
      return match !== null && (match[3] ?? "").trimEnd() === key && (match[4] ?? "").trim().replace(/^#.*/, "") === "";
    });
    if (at < 0) throw new YamlError(`no top-level ${key} list`);
    from = at + 1;
  }
  while (from < lines.length && (lines[from].blank || lines[from].comment)) from += 1;
  if (from >= lines.length || !isDash(lines[from].text)) throw new YamlError("expected a block sequence");
  return from;
}

export function sequenceEntries(text, key) {
  const lines = prepare(text);
  const start = findSequenceStart(lines, key);
  const indent = lines[start].indent;
  const begins = [];
  let end = lines.length;
  for (let at = start; at < lines.length; at += 1) {
    const line = lines[at];
    if (line.blank || line.comment) continue;
    if (line.indent < indent) {
      end = at;
      break;
    }
    if (line.indent === indent && isDash(line.text)) begins.push(at);
  }
  return begins.map((from, index) => {
    const chunk = lines.slice(from, begins[index + 1] ?? end);
    try {
      return { value: parseCursor({ lines: chunk, at: 0, unterminated: !text.endsWith("\n") && from + chunk.length === lines.length })[0] };
    } catch (error) {
      if (error instanceof YamlError) return { error };
      throw error;
    }
  });
}
