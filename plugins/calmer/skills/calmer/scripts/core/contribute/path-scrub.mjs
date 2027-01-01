import { realpathSync } from "node:fs";

const LETTERS = "\\p{L}\\p{N}\\p{M}\\p{Extended_Pictographic}\\u200d\\ufe0f";
const NAME_CHAR = `[${LETTERS}_.@+=,%#&!~$^-]`;
const DIR_CHAR = `[${LETTERS}_.@+=,%#&!~$^'\\[\\]{}();-]`;
const DIR_WORD = `(?:\\\\ |${DIR_CHAR})+`;
const SEGMENT = `${DIR_WORD}(?: ${DIR_WORD})*`;
const NAME = `${NAME_CHAR}+`;
const PLAIN = "[\\p{L}\\p{N}_@+=,%-]+";
const CLOSED_BY_LINE_OR_BRACKET = `(?: ${NAME})+?(?=(?::\\d+)+(?![\\p{L}\\p{N}_])|\\))`;
const CLOSED_BY_EXTENSION = `(?: ${NAME})*? ${PLAIN}(?:\\.${PLAIN})+(?=[ \\t]*$|[:,;][ \\t])`;
const LAST = `${NAME}(?:[\\\\/]|${CLOSED_BY_LINE_OR_BRACKET}|${CLOSED_BY_EXTENSION})?`;
const SEP = "[\\\\/]+";
const NOT_AFTER_NAME = "(?<![\\p{L}\\p{N}_/.~$-])";
const NOT_URL_SLASHES = "(?:(?<!:)|(?!\\/\\/))";

const WINDOWS_DRIVE = `(?<![\\p{L}\\p{N}_])(?:[\\\\/]{2}[?.][\\\\/])?[A-Za-z]:(?:${SEP}(?:${SEGMENT}${SEP})*(?:${LAST})?|(?:${SEGMENT}${SEP})+(?:${LAST})?)`;
const UNC = `(?<![\\p{L}\\p{N}_:\\\\/.])(?:\\\\{2,4}|\\/\\/)(?:${SEGMENT}${SEP})*${LAST}`;
const ROOTED = `${NOT_AFTER_NAME}${NOT_URL_SLASHES}(?:~[\\p{L}\\p{N}_.-]*)?\\/+(?:${SEGMENT}\\/+)+${LAST}`;
const DOTTED = `${NOT_AFTER_NAME}${NOT_URL_SLASHES}(?:\\.{1,2}${SEP})+(?:${SEGMENT}${SEP})*${LAST}`;
const VARIABLE = `${NOT_AFTER_NAME}(?:\\$[Ee]nv:[A-Za-z_]\\w*|\\$\\{[Ee]nv:[^{}\\n]+\\}|\\$\\{?[A-Za-z_]\\w*\\}?|%[A-Za-z_]\\w*%|~(?=\\\\))${SEP}(?:${SEGMENT}${SEP})*${LAST}`;
const BARE = `(?<![\\p{L}\\p{N}_/.~$@%\\\\:-])(?:${NAME}${SEP}){2,}${LAST}`;

const HOME_PATH_UNIT = "[^\\n\"'`()<>\\t :]|:(?![0-9])|(?=([ \\t]+))\\1|(?=(:[0-9]+(?::[0-9]+)*))\\2";
const HOME_PATH = `(?<![\\w:/.~$-])~\\/(?:${HOME_PATH_UNIT})*?(?=(?::\\d+)*(?:[)"\`<>]|'(?![\\p{L}\\p{N}_])|[:,;][ \\t](?![^\\s/]*\\/)|[ \\t]*$))`;

const PATTERNS = [HOME_PATH, WINDOWS_DRIVE, UNC, ROOTED, DOTTED, VARIABLE, BARE].map((source) => new RegExp(source, "gmu"));

const QUOTES = new Set(['"', "'", "`"]);
const OPENING = /~|\/|\.{1,2}[\\/]|[A-Za-z]:(?![ \t])|\\\\|\$\{?[A-Za-z_]|%[A-Za-z_]/y;
const WORD_CHAR = /[\p{L}\p{N}_]/u;
const SEPARATOR = /[\\/]/;
const WINDOWS_HOME = /^(?:[A-Za-z]:[\\/]|\\\\)/;
const PRIVATE_ALIASED = /^\/(?:var|tmp|etc)(?:\/|$)/;

function closerOf(line, quote, from) {
  for (let at = line.indexOf(quote, from); at >= 0; at = line.indexOf(quote, at + 1)) {
    const next = line[at + 1];
    if (next === undefined || !WORD_CHAR.test(next)) return at;
  }
  return -1;
}

function scrubQuotedLine(line) {
  let out = "";
  let copied = 0;
  let dead = "";
  for (let at = 0; at < line.length; at += 1) {
    const quote = line[at];
    if (!QUOTES.has(quote) || dead.includes(quote)) continue;
    OPENING.lastIndex = at + 1;
    if (!OPENING.test(line)) continue;
    const close = closerOf(line, quote, at + 1);
    if (close < 0) {
      dead += quote;
      continue;
    }
    if (!SEPARATOR.test(line.slice(at + 2, close))) continue;
    out += `${line.slice(copied, at + 1)}<path>${quote}`;
    copied = close + 1;
    at = close;
  }
  return out + line.slice(copied);
}

const realOf = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return null;
  }
};

function spellings(home) {
  const forms = [home];
  if (WINDOWS_HOME.test(home)) {
    forms.push(home.replaceAll("\\", "/"), home.replaceAll("/", "\\"), home.replaceAll("\\", "\\\\"));
  } else if (home.startsWith("/private/")) forms.push(home.slice("/private".length));
  else if (PRIVATE_ALIASED.test(home)) forms.push(`/private${home}`);
  return forms;
}

export function homeForms(home) {
  if (typeof home !== "string") return [];
  const base = home.replace(/[\\/]+$/, "");
  if (base.length < 2) return [];
  const real = realOf(base);
  const forms = new Set([...spellings(base), ...(real && real.length > 1 ? spellings(real) : [])]);
  return [...forms].filter((form) => form.length > 1).sort((a, b) => b.length - a.length);
}

const ENCODED_SEPARATOR = /%(?:25)*(?:2f|5c)/i;
const ENCODED_PRINTABLE = /%(?:25)*([2-6][0-9a-f]|7[0-9a-e])/gi;

const decodeWord = (word) => ENCODED_SEPARATOR.test(word) ? word.replace(ENCODED_PRINTABLE, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : word;

export const unescapeSlashes = (text) => text.replace(/\S+/g, decodeWord).replace(/\\+\/|\\u002f/gi, "/");

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function hideHome(text, forms) {
  return forms.reduce((out, form) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}_.~$/-])${escape(form)}(?![\\p{L}\\p{N}_@+=%-]|~\\d|\\.[\\p{L}\\p{N}_-])`, "giu"), "~"), text);
}

export function scrubPaths(text) {
  const quoted = text.split("\n").map(scrubQuotedLine).join("\n");
  return PATTERNS.reduce((out, pattern) => out.replace(pattern, "<path>"), quoted);
}
