import { joinExample } from "./rules.mjs";

export { joinExample };

const MAX_LENGTH = 1000;
const MAX_STEPS = 100000;
const SPLIT_AT = 2;
const PADDING = ["", "a", " "];
const QUANTIFIER = /\{(\d+)(?:,\d*)?\}/y;
const SIMPLE_ESCAPES = { n: "\n", r: "\r", t: "\t", v: "\v", f: "\f", 0: "\0" };
const CLASS_ESCAPES = "dDwWsS";
const UPPER = "SEDBFHJLNPRTVXZACGIKMOQUWY";
const LOWER = "acegikmoqsuwybdfhjlnprtvxz";
const DIGITS = "1234567890";
const PUNCTUATION = " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~\t\n\r";

const interleave = (...texts) => Array.from({ length: Math.max(...texts.map((text) => text.length)) }, (_, index) => texts.map((text) => text[index] ?? "").join("")).join("");
const PALETTE = [...new Set(interleave(UPPER, LOWER, DIGITS) + PUNCTUATION)];

class Unsupported extends Error {}

function parse(source, unicode) {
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

function candidatesFor(piece, flags) {
  const member = new RegExp(`^(?:${piece})$`, flags);
  return PALETTE.filter((char) => member.test(char));
}

function pick(piece, state) {
  if (!state.candidates.has(piece)) state.candidates.set(piece, candidatesFor(piece, state.flags));
  const options = state.candidates.get(piece);
  if (options.length === 0) throw new Unsupported("a class without a printable ASCII member");
  state.picked += 1;
  return options[(state.picked - 1) % options.length];
}

function push(state, text) {
  state.parts.push(text);
  state.length += text.length;
  if (state.length > MAX_LENGTH) throw new Unsupported("the sample is over the length cap");
}

function emit(node, state) {
  state.steps += 1;
  if (state.steps > MAX_STEPS) throw new Unsupported("too many repetitions");
  if (node.type === "seq") for (const item of node.items) emit(item, state);
  else if (node.type === "alt") emit(node.options[0], state);
  else if (node.type === "rep") {
    if (node.min > MAX_LENGTH) throw new Unsupported("a count over the length cap");
    for (let count = 0; count < node.min; count += 1) emit(node.node, state);
  } else if (node.type === "lit") push(state, node.text);
  else if (node.type === "set") push(state, pick(node.piece, state));
  else if (node.type !== "edge") throw new Unsupported(node.type);
}

function compile(regex, flags) {
  try {
    const tester = new RegExp(regex, String(flags).replace(/[gyd]/g, ""));
    return tester.unicodeSets ? null : tester;
  } catch {
    return null;
  }
}

function build(tester) {
  const state = { parts: [], length: 0, steps: 0, picked: 0, candidates: new Map(), flags: [...tester.flags].filter((flag) => "isu".includes(flag)).join("") };
  try {
    emit(parse(tester.source, tester.unicode), state);
  } catch (error) {
    if (error instanceof Unsupported) return "";
    throw error;
  }
  return state.parts.join("");
}

export function sampleFor(regex, flags = "") {
  const tester = compile(regex, flags);
  if (tester === null) return null;
  const sample = build(tester);
  if (sample === "") return null;
  for (const before of PADDING) {
    for (const after of PADDING) {
      const text = `${before}${sample}${after}`;
      if (tester.test(text)) return text;
    }
  }
  return null;
}

export function splitExample(text) {
  const chars = [...text];
  if (chars.length < 2) return text;
  const cut = Math.min(SPLIT_AT, chars.length - 1);
  return [chars.slice(0, cut).join(""), chars.slice(cut).join("")];
}
