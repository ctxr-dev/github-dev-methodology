const ESCAPES = { b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };
const BARE_KEY = /[A-Za-z0-9_-]+/y;
const BOOLEAN = /(?:true|false)(?![\w-])/y;
const NUMBER = /[+-]?\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?(?![\w:.-])/y;
const LINE_JOIN = /[ \t]*\n\s*/y;
const MAX_QUOTE_RUN = 5;

const newTable = () => Object.create(null);

function fail(message) {
  throw new Error(message);
}

function match(state, pattern) {
  pattern.lastIndex = state.at;
  const found = pattern.exec(state.text);
  if (found === null) return null;
  state.at += found[0].length;
  return found[0];
}

function skipInline(state) {
  while (state.text[state.at] === " " || state.text[state.at] === "\t") state.at += 1;
}

function skipComment(state) {
  if (state.text[state.at] !== "#") return;
  const end = state.text.indexOf("\n", state.at);
  state.at = end === -1 ? state.text.length : end;
}

function skipBlank(state) {
  for (;;) {
    const ch = state.text[state.at];
    if (ch === " " || ch === "\t" || ch === "\n") state.at += 1;
    else if (ch === "#") skipComment(state);
    else return;
  }
}

function skipLine(state) {
  const end = state.text.indexOf("\n", state.at);
  state.at = end === -1 ? state.text.length : end + 1;
}

function endLine(state) {
  skipInline(state);
  skipComment(state);
  if (state.at < state.text.length && state.text[state.at] !== "\n") fail("unexpected text after a value");
}

function expect(state, token) {
  if (!state.text.startsWith(token, state.at)) fail(`expected ${token}`);
  state.at += token.length;
}

function readEscape(state) {
  const code = state.text[state.at + 1];
  if (Object.hasOwn(ESCAPES, code)) {
    state.at += 2;
    return ESCAPES[code];
  }
  if (code === "u" || code === "U") {
    const size = code === "u" ? 4 : 8;
    const digits = state.text.slice(state.at + 2, state.at + 2 + size);
    if (digits.length !== size || !/^[0-9a-fA-F]+$/.test(digits)) fail("bad unicode escape");
    state.at += 2 + size;
    return String.fromCodePoint(Number.parseInt(digits, 16));
  }
  fail("bad escape");
}

function readBasic(state, multiline) {
  const quote = multiline ? '"""' : '"';
  state.at += quote.length;
  if (multiline && state.text[state.at] === "\n") state.at += 1;
  let value = "";
  for (;;) {
    if (state.at >= state.text.length) fail("unterminated string");
    const ch = state.text[state.at];
    if (ch === "\\") {
      const next = state.text[state.at + 1];
      if (multiline && (next === " " || next === "\t" || next === "\n")) {
        state.at += 1;
        if (match(state, LINE_JOIN) === null) fail("bad line ending backslash");
      } else value += readEscape(state);
    } else if (ch === '"' && !multiline) {
      state.at += 1;
      return value;
    } else if (ch === "\n" && !multiline) fail("newline in a single-line string");
    else if (multiline && state.text.startsWith(quote, state.at)) {
      let run = 3;
      while (run < MAX_QUOTE_RUN && state.text[state.at + run] === '"') run += 1;
      state.at += run;
      return value + '"'.repeat(run - 3);
    } else {
      value += ch;
      state.at += 1;
    }
  }
}

function readLiteral(state, multiline) {
  const quote = multiline ? "'''" : "'";
  state.at += quote.length;
  if (multiline && state.text[state.at] === "\n") state.at += 1;
  const start = state.at;
  const end = state.text.indexOf(quote, start);
  if (end === -1) fail("unterminated string");
  const body = state.text.slice(start, end);
  if (!multiline) {
    if (body.includes("\n")) fail("newline in a single-line string");
    state.at = end + 1;
    return body;
  }
  let run = 3;
  while (run < MAX_QUOTE_RUN && state.text[end + run] === "'") run += 1;
  state.at = end + run;
  return body + "'".repeat(run - 3);
}

function readString(state) {
  const double = state.text[state.at] === '"';
  const multiline = state.text.startsWith(double ? '"""' : "'''", state.at);
  return double ? readBasic(state, multiline) : readLiteral(state, multiline);
}

function readKey(state) {
  const parts = [];
  for (;;) {
    skipInline(state);
    const ch = state.text[state.at];
    const part = ch === '"' || ch === "'" ? readString(state) : match(state, BARE_KEY);
    if (part === null) fail("expected a key");
    parts.push(part);
    skipInline(state);
    if (state.text[state.at] !== ".") return parts.join(".");
    state.at += 1;
  }
}

function readArray(state) {
  state.at += 1;
  const items = [];
  for (;;) {
    skipBlank(state);
    if (state.text[state.at] === "]") {
      state.at += 1;
      return items;
    }
    items.push(readValue(state));
    skipBlank(state);
    if (state.text[state.at] === ",") state.at += 1;
    else if (state.text[state.at] !== "]") fail("expected , or ]");
  }
}

function readInlineTable(state) {
  state.at += 1;
  const table = newTable();
  for (;;) {
    skipBlank(state);
    if (state.text[state.at] === "}") {
      state.at += 1;
      return table;
    }
    const key = readKey(state);
    skipInline(state);
    expect(state, "=");
    skipInline(state);
    table[key] = readValue(state);
    skipBlank(state);
    if (state.text[state.at] === ",") state.at += 1;
    else if (state.text[state.at] !== "}") fail("expected , or }");
  }
}

function readValue(state) {
  const ch = state.text[state.at];
  if (ch === '"' || ch === "'") return readString(state);
  if (ch === "[") return readArray(state);
  if (ch === "{") return readInlineTable(state);
  const flag = match(state, BOOLEAN);
  if (flag !== null) return flag === "true";
  const number = match(state, NUMBER);
  if (number === null) fail("unsupported value");
  return Number(number.replaceAll("_", ""));
}

function readHeader(state) {
  const double = state.text.startsWith("[[", state.at);
  state.at += double ? 2 : 1;
  const name = readKey(state);
  expect(state, double ? "]]" : "]");
  endLine(state);
  return { name, double };
}

function readTables(text) {
  const state = { text: text.replaceAll("\r\n", "\n"), at: 0 };
  const rules = [];
  let current = newTable();
  for (;;) {
    skipBlank(state);
    if (state.at >= state.text.length) break;
    const isHeader = state.text[state.at] === "[";
    try {
      if (isHeader) {
        const header = readHeader(state);
        current = newTable();
        if (header.double && header.name === "rules") rules.push(current);
      } else {
        const key = readKey(state);
        skipInline(state);
        expect(state, "=");
        skipInline(state);
        current[key] = readValue(state);
        endLine(state);
      }
    } catch {
      if (isHeader) current = newTable();
      else current.unreadable = true;
      skipLine(state);
    }
  }
  return rules;
}

const isText = (value) => typeof value === "string" && value !== "";

function toRaw(table) {
  if (table.unreadable === true || !isText(table.id) || !isText(table.regex)) return undefined;
  if (Array.isArray(table.components) && table.components.length > 0) return undefined;
  if (table.skipReport === true) return undefined;
  const raw = { id: table.id, regex: table.regex };
  if (typeof table.entropy === "number" && Number.isFinite(table.entropy)) raw.entropy = table.entropy;
  const keywords = Array.isArray(table.keywords) ? table.keywords.filter(isText) : [];
  if (keywords.length > 0) raw.keywords = keywords;
  return raw;
}

export function read(text, path) {
  const tables = readTables(text);
  if (tables.length === 0) fail(`${path} holds no [[rules]] tables`);
  return tables.map(toRaw).filter((raw) => raw !== undefined);
}
