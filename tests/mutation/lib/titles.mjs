const TITLE_WORDS = new Set(["test", "it", "describe", "suite"]);
const REGEX_AFTER = new Set(["", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", ";", "+", "-", "*", "%", "<", ">", "~", "^"]);
const WORD = /[A-Za-z_$][\w$]*/y;
const MODIFIER = /\.(?:skip|todo|only)(?![\w$])/y;
const OPENING = /\s*\(\s*/y;
const DATA_PATH = /["'`]((?:\.{1,2}\/|[\w.-]+\/)[\w./-]*\.(?:json|mjs|js|md|txt))["'`]/g;
const ESCAPES = { n: "\n", t: "\t", r: "\r" };

const unescape = (char) => ESCAPES[char] ?? char;
const isSpace = (char) => char !== undefined && /\s/.test(char);
const isQuote = (char) => char === '"' || char === "'" || char === "`";
const sticky = (pattern, text, at) => {
  pattern.lastIndex = at;
  return pattern.test(text);
};
const lineEnd = (text, at) => (text.indexOf("\n", at) === -1 ? text.length : text.indexOf("\n", at));
const blockEnd = (text, at) => (text.indexOf("*/", at + 2) === -1 ? text.length : text.indexOf("*/", at + 2) + 2);
const readQuote = (text, at) => (text[at] === "`" ? readTemplate : readString)(text, at);
const squash = (pieces) => pieces.filter((piece, index) => piece !== "" || index === 0 || index === pieces.length - 1);

function readString(text, at) {
  const quote = text[at];
  let value = "";
  let i = at + 1;
  while (i < text.length && text[i] !== quote) {
    value += text[i] === "\\" ? unescape(text[i + 1]) : text[i];
    i += text[i] === "\\" ? 2 : 1;
  }
  return { pieces: [value], end: i + 1 };
}

function skipRegex(text, at) {
  let inClass = false;
  let i = at + 1;
  while (i < text.length && text[i] !== "\n") {
    const char = text[i];
    if (char === "\\") i += 2;
    else if (!inClass && char === "/") return i + 1;
    else {
      inClass = inClass ? char !== "]" : char === "[";
      i += 1;
    }
  }
  return i;
}

function skipCode(text, at, stops) {
  let depth = 0;
  let previous = "";
  let i = at;
  while (i < text.length) {
    const char = text[i];
    if (depth === 0 && stops.includes(char)) return i;
    if (isQuote(char)) {
      i = readQuote(text, i).end;
      previous = "a";
    } else if (char === "/" && REGEX_AFTER.has(previous)) {
      i = skipRegex(text, i);
      previous = "a";
    } else {
      depth += "([{".includes(char) ? 1 : ")]}".includes(char) ? -1 : 0;
      if (!isSpace(char)) previous = char;
      i += 1;
    }
  }
  return i;
}

function readTemplate(text, at) {
  const pieces = [""];
  let i = at + 1;
  while (i < text.length && text[i] !== "`") {
    if (text[i] === "\\") {
      pieces[pieces.length - 1] += unescape(text[i + 1]);
      i += 2;
    } else if (text[i] === "$" && text[i + 1] === "{") {
      i = skipCode(text, i + 2, "}") + 1;
      pieces.push("");
    } else {
      pieces[pieces.length - 1] += text[i];
      i += 1;
    }
  }
  return { pieces, end: i + 1 };
}

function readTitle(text, at) {
  const pieces = [""];
  let i = at;
  for (;;) {
    while (isSpace(text[i])) i += 1;
    if (isQuote(text[i])) {
      const literal = readQuote(text, i);
      pieces[pieces.length - 1] += literal.pieces[0];
      pieces.push(...literal.pieces.slice(1));
      i = literal.end;
    } else {
      i = skipCode(text, i, "+,);");
      pieces.push("");
    }
    while (isSpace(text[i])) i += 1;
    if (text[i] === "+") i += 1;
    else return text[i] === "," || text[i] === ")" ? { pieces, end: i } : null;
  }
}

function readCall(text, at, found) {
  let i = at;
  if (sticky(MODIFIER, text, i)) i = MODIFIER.lastIndex;
  if (!sticky(OPENING, text, i)) return at;
  const title = readTitle(text, OPENING.lastIndex);
  if (title === null) found.templates.push(["", ""]);
  else if (title.pieces.length === 1) found.literals.push(title.pieces[0]);
  else found.templates.push(squash(title.pieces));
  return title === null ? OPENING.lastIndex : title.end;
}

export const dataPaths = (source) => [...source.matchAll(DATA_PATH)].map((match) => match[1]);

export function titlesOf(source, data = "") {
  const found = { data: `${source}\n${data}`, literals: [], templates: [] };
  let previous = "";
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    if (char === "/" && source[i + 1] === "/") i = lineEnd(source, i);
    else if (char === "/" && source[i + 1] === "*") i = blockEnd(source, i);
    else if (isQuote(char)) {
      i = readQuote(source, i).end;
      previous = "a";
    } else if (char === "/" && REGEX_AFTER.has(previous)) {
      i = skipRegex(source, i);
      previous = "a";
    } else if (sticky(WORD, source, i)) {
      const afterMember = source[i - 1] === ".";
      const word = source.slice(i, WORD.lastIndex);
      i = WORD.lastIndex;
      previous = "a";
      if (!afterMember && TITLE_WORDS.has(word)) i = readCall(source, i, found);
    } else {
      if (!isSpace(char)) previous = char;
      i += 1;
    }
  }
  return found;
}

function fillThrough(pieces, index, rest) {
  if (rest === "") return true;
  if (index === pieces.length) return false;
  const piece = pieces[index];
  const trailing = index === pieces.length - 1 && piece === "";
  for (let at = 0; at <= rest.length; at += 1) {
    const tail = rest.slice(at);
    if (piece.startsWith(tail) && (tail !== "" || trailing)) return true;
    if (piece !== "" && tail.startsWith(piece) && fillThrough(pieces, index + 1, tail.slice(piece.length))) return true;
  }
  return false;
}

function startsAt(pieces, index, offset, test) {
  const run = pieces[index].slice(offset);
  return test.startsWith(run) && fillThrough(pieces, index + 1, test.slice(run.length));
}

function spells(pieces, test) {
  const leading = pieces[0] === "" ? [[0, 0]] : [];
  const inside = pieces.flatMap((piece, index) => Array.from({ length: piece.length }, (_, offset) => [index, offset]));
  return pieces.some((piece) => piece !== "" && piece.includes(test)) || [...leading, ...inside].some(([index, offset]) => startsAt(pieces, index, offset, test));
}

const isComputed = (pieces) => pieces.every((piece) => piece === "");

export const namesTitle = (titles, test) => titles.literals.some((title) => title.includes(test))
  || titles.templates.some((pieces) => (isComputed(pieces) ? titles.data.includes(test) : spells(pieces, test)));
