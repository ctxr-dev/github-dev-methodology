const QUANTIFIER = /\{(\d+)(?:,\d*)?\}/y;
const SIMPLE_ESCAPES = { n: "\n", r: "\r", t: "\t", v: "\v", f: "\f", 0: "\0" };
const CLASS_ESCAPES = "dDwWsS";

export class Unsupported extends Error {}

export function parseRegex(source, unicode) {
  let at = 0;

  const fail = (reason) => {
    throw new Unsupported(reason);
  };

  const skipPast = (char) => {
    const end = source.indexOf(char, at);
    if (end === -1) fail(`no ${char} after position ${at}`);
    at = end + 1;
  };

  const codePointAt = (position) => String.fromCodePoint(source.codePointAt(position));

  const hexEscape = (digits) => {
    const code = parseInt(source.slice(at, at + digits), 16);
    at += digits;
    return String.fromCharCode(code);
  };

  const braceEscape = () => {
    const start = at + 1;
    skipPast("}");
    return String.fromCodePoint(parseInt(source.slice(start, at - 1), 16));
  };

  function literalEscape() {
    const char = codePointAt(at + 1);
    at += 1 + char.length;
    if (Object.hasOwn(SIMPLE_ESCAPES, char)) return SIMPLE_ESCAPES[char];
    if (char === "x") return hexEscape(2);
    if (char === "u") return source[at] === "{" ? braceEscape() : hexEscape(4);
    if (char === "c") {
      at += 1;
      return String.fromCharCode(source.charCodeAt(at - 1) % 32);
    }
    return char;
  }

  function escape() {
    const next = source[at + 1];
    if (next === undefined) fail("a dangling escape");
    if (CLASS_ESCAPES.includes(next)) {
      at += 2;
      return { type: "set", piece: `\\${next}` };
    }
    if (unicode && (next === "p" || next === "P")) {
      const start = at;
      skipPast("}");
      return { type: "set", piece: source.slice(start, at) };
    }
    if (next === "b" || next === "B") {
      at += 2;
      return { type: "edge" };
    }
    if (next === "k") {
      skipPast(">");
      return { type: "reference" };
    }
    if (/[1-9]/.test(next)) {
      at += 2;
      while (/\d/.test(source[at] ?? "")) at += 1;
      return { type: "reference" };
    }
    return { type: "lit", text: literalEscape() };
  }

  function charClass() {
    let end = at + 1;
    if (source[end] === "^") end += 1;
    while (end < source.length && source[end] !== "]") end += source[end] === "\\" ? 2 : 1;
    const piece = source.slice(at, end + 1);
    at = end + 1;
    return { type: "set", piece };
  }

  function group() {
    at += 1;
    let look = false;
    if (source[at] === "?") {
      if (source.startsWith("?:", at)) at += 2;
      else if (/^\?<?[=!]/.test(source.slice(at, at + 3))) {
        look = true;
        at += source[at + 1] === "<" ? 3 : 2;
      } else if (source[at + 1] === "<") skipPast(">");
      else fail("a group modifier");
    }
    const node = alternation();
    if (source[at] !== ")") fail("an unbalanced group");
    at += 1;
    return look ? { type: "look" } : node;
  }

  function atom() {
    const char = source[at];
    if (char === "(") return group();
    if (char === "[") return charClass();
    if (char === "\\") return escape();
    if (char === ".") {
      at += 1;
      return { type: "set", piece: "." };
    }
    if (char === "^" || char === "$") {
      at += 1;
      return { type: "edge" };
    }
    const text = codePointAt(at);
    at += text.length;
    return { type: "lit", text };
  }

  function quantified(node) {
    const char = source[at];
    let min;
    if (char === "*" || char === "?") min = 0;
    else if (char === "+") min = 1;
    else if (char === "{") {
      QUANTIFIER.lastIndex = at;
      const found = QUANTIFIER.exec(source);
      if (found === null) return node;
      min = Number(found[1]);
      at += found[0].length - 1;
    } else return node;
    at += 1;
    if (source[at] === "?") at += 1;
    return { type: "rep", node, min };
  }

  function sequence() {
    const items = [];
    while (at < source.length && source[at] !== "|" && source[at] !== ")") items.push(quantified(atom()));
    return { type: "seq", items };
  }

  function alternation() {
    const options = [sequence()];
    while (source[at] === "|") {
      at += 1;
      options.push(sequence());
    }
    return options.length === 1 ? options[0] : { type: "alt", options };
  }

  const tree = alternation();
  if (at < source.length) fail("an unbalanced group");
  return tree;
}
