import { buildMatcher } from "./engine.mjs";

export const MIN_VALUE_LENGTH = 8;
export const WRAPPED_LINE_LENGTH = 40;
export const MAX_VALUE_LENGTH = 8192;
export const MAX_DEPTH = 2;
export const MAX_DECODED_BYTES = 8 * 1024 * 1024;
export const WRAP_WIDTHS = Object.freeze([76, 64]);
const ALNUM = /[A-Za-z0-9]/;
const NON_ASCII = /[^\x20-\x7e]/g;

const LONG_WORDS = ["SECRET", "TOKEN", "PASSWORD", "PASSWD", "PASSPHRASE", "CREDENTIAL", "PRIVATE"];
const SHORT_WORDS = ["KEY", "PASS", "AUTH"];
const NAME_TOKEN = /[^A-Za-z0-9]+|(?<=[a-z])(?=[A-Z])/;
const URL_PASSWORD = /[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:([^\s@/]+)@/gi;
const ARMOR_LINE = /^-----(?:BEGIN|END) [A-Z0-9 ]+-----$/;
const BASE64_RUN = /[A-Za-z0-9+/_-]{24,}={0,2}/g;
const SHORT_TAIL = /\r?\n([A-Za-z0-9+/_-]{1,23}={0,2})(?=\r?\n|$)/y;
const DOUBLE_QUOTE_SPECIALS = new RegExp("[\"\\\\$`]", "g");
const URL_RESERVED = /[!'()*]/g;
const UTF16_LE = /(?:[\x20-\x7e]\x00){8,}/g;
const UTF16_BE = /(?:\x00[\x20-\x7e]){8,}/g;
const SHELL_PLAIN = /^[A-Za-z0-9_@%+=:,./-]*$/;
const LEAD_DROP = [0, 2, 3];

export function qualifiesByName(name) {
  if (LONG_WORDS.some((word) => name.toUpperCase().includes(word))) return true;
  return name.split(NAME_TOKEN).some((token) => SHORT_WORDS.some((word) => token.toUpperCase().endsWith(word)));
}

function base64Forms(bytes) {
  const forms = [];
  for (let lead = 0; lead < 3; lead += 1) {
    const total = lead + bytes.length;
    const encoded = Buffer.concat([Buffer.alloc(lead), bytes]).toString("base64").replaceAll("=", "");
    const end = total % 3 === 0 ? encoded.length : encoded.length - 1;
    const form = encoded.slice(LEAD_DROP[lead], end);
    forms.push(form, form.replaceAll("+", "-").replaceAll("/", "_"));
  }
  return forms;
}

function wrapped(text, width, separator) {
  const lines = [];
  for (let at = 0; at < text.length; at += width) lines.push(text.slice(at, at + width));
  return lines.join(separator);
}

function wrappedForms(bytes) {
  const padded = bytes.toString("base64");
  return WRAP_WIDTHS.flatMap((width) => (padded.length > width ? [wrapped(padded, width, "\n"), wrapped(padded, width, "\r\n")] : []));
}

const percent = (code, upper) => {
  const hex = code.toString(16).padStart(2, "0");
  return `%${upper ? hex.toUpperCase() : hex}`;
};

function percentAll(value, upper) {
  return [...Buffer.from(value, "utf8")].map((byte) => (ALNUM.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : percent(byte, upper))).join("");
}

function urlForms(value) {
  const encoded = encodeURIComponent(value);
  const strict = (upper) => encoded.replaceAll(URL_RESERVED, (char) => percent(char.charCodeAt(0), upper));
  return [encoded, encoded.replaceAll("%20", "+"), strict(true), strict(false), percentAll(value, true), percentAll(value, false)];
}

const unicodeEscape = (char, upper) => {
  const hex = char.charCodeAt(0).toString(16).padStart(4, "0");
  return `\\u${upper ? hex.toUpperCase() : hex}`;
};

function jsonForms(value) {
  const body = JSON.stringify(value).slice(1, -1);
  const ascii = (upper) => body.replaceAll(NON_ASCII, (char) => unicodeEscape(char, upper));
  return [body, ascii(false), ascii(true), body.replaceAll("/", "\\/")];
}

function shellForms(value) {
  if (SHELL_PLAIN.test(value)) return [];
  return [
    `'${value.replaceAll("'", "'\\''")}'`,
    `$'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'").replaceAll("\n", "\\n").replaceAll("\t", "\\t")}'`,
    value.replaceAll(/[^A-Za-z0-9_@%+=:,./-]/g, "\\$&"),
    `"${value.replaceAll(DOUBLE_QUOTE_SPECIALS, "\\$&")}"`,
  ];
}

export function variantsOf(value) {
  const bytes = Buffer.from(value, "utf8");
  const forms = [value, ...base64Forms(bytes), ...wrappedForms(bytes), bytes.toString("hex"), bytes.toString("hex").toUpperCase(), ...urlForms(value), ...jsonForms(value), ...shellForms(value)];
  return [...new Set(forms)].filter((form) => form.length >= MIN_VALUE_LENGTH);
}

export function expandValue(value) {
  if (typeof value !== "string") return [];
  const found = new Set();
  const add = (text) => {
    if (text.length >= MIN_VALUE_LENGTH && text.length <= MAX_VALUE_LENGTH && !ARMOR_LINE.test(text)) found.add(text);
  };
  add(value);
  add(value.trim());
  if (value.includes("\n")) for (const line of value.split(/\r?\n/)) add(line.trim());
  return [...found];
}

export function valuesFromEnv(env) {
  const values = [];
  for (const [name, value] of Object.entries(env)) {
    if (typeof value !== "string" || value.length < MIN_VALUE_LENGTH) continue;
    if (qualifiesByName(name)) values.push(value);
    for (const match of value.matchAll(URL_PASSWORD)) {
      values.push(match[1]);
      try {
        values.push(decodeURIComponent(match[1]));
      } catch {
        continue;
      }
    }
  }
  return values.filter((value) => value.length >= MIN_VALUE_LENGTH);
}

function runsOf(text) {
  const found = [];
  let budget = MAX_DECODED_BYTES;
  let current = null;
  const close = () => {
    if (current === null) return;
    const last = current.parts.at(-1);
    SHORT_TAIL.lastIndex = current.end;
    const tail = last[1] - last[0] >= WRAPPED_LINE_LENGTH ? SHORT_TAIL.exec(text) : null;
    if (tail !== null) {
      current.parts.push([current.end + tail[0].length - tail[1].length, current.end + tail[0].length]);
      current.end += tail[0].length;
    }
    found.push(current);
    current = null;
  };
  BASE64_RUN.lastIndex = 0;
  for (let match = BASE64_RUN.exec(text); match !== null && budget > 0; match = BASE64_RUN.exec(text)) {
    const start = match.index;
    const end = start + match[0].length;
    budget -= match[0].length;
    const gap = current === null ? -1 : text.slice(current.end, start);
    if (current !== null && (gap === "\n" || gap === "\r\n")) {
      current.parts.push([start, end]);
      current.end = end;
    } else {
      close();
      current = { start, end, parts: [[start, end]] };
    }
  }
  close();
  return found;
}

function decodings(run, text) {
  const joined = run.parts.map(([from, to]) => text.slice(from, to)).join("").replaceAll("=", "");
  const results = [];
  for (let offset = 0; offset < 4; offset += 1) {
    const bytes = Buffer.from(joined.slice(offset), "base64");
    if (bytes.length > 0) results.push(bytes.toString("utf8"));
  }
  return results;
}

function utf16Views(text) {
  const views = [];
  for (const [pattern, keep] of [[UTF16_LE, 0], [UTF16_BE, 1]]) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
      views.push({ start: match.index, end: match.index + match[0].length, text: [...match[0]].filter((_, at) => at % 2 === keep).join("") });
    }
  }
  return views;
}

export function createExactLayer({ env = {}, values = [] } = {}) {
  const known = new Set();
  let variants = [];
  let direct = null;
  let plain = null;
  let longest = 0;

  function register(input) {
    let added = 0;
    for (const value of [].concat(input)) {
      for (const part of expandValue(value)) {
        if (known.has(part)) continue;
        known.add(part);
        added += 1;
      }
    }
    if (added > 0) {
      variants = [...new Set([...known].flatMap((part) => variantsOf(part)))];
      longest = variants.reduce((size, form) => Math.max(size, form.length), 0);
      direct = null;
      plain = null;
    }
    return added;
  }

  function directHits(text, hits) {
    direct ??= buildMatcher(variants);
    direct.scan(text, (index, end) => hits.push({ start: end - variants[index].length, end }));
  }

  function plainHits(text) {
    plain ??= buildMatcher([...known]);
    let found = false;
    plain.scan(text, () => {
      found = true;
    });
    return found;
  }

  function decodedHits(text, hits, depth) {
    for (const run of runsOf(text)) {
      const hidden = decodings(run, text);
      let found = hidden.some(plainHits);
      if (!found && depth < MAX_DEPTH) found = hidden.some((inner) => deeper(inner, depth + 1));
      if (found) hits.push({ start: run.start, end: run.end });
    }
    if (depth === 1) {
      for (const view of utf16Views(text)) if (plainHits(view.text)) hits.push({ start: view.start, end: view.end });
    }
  }

  function deeper(text, depth) {
    const inner = [];
    decodedHits(text, inner, depth);
    return inner.length > 0;
  }

  function scan(text) {
    if (known.size === 0 || text.length === 0) return [];
    const hits = [];
    directHits(text, hits);
    decodedHits(text, hits, 1);
    return hits.sort((a, b) => a.start - b.start || a.end - b.end);
  }

  register(valuesFromEnv(env));
  register(values);
  return Object.freeze({ register, scan, size: () => known.size, longest: () => longest });
}
