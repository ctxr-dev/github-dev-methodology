import { Unsupported, parseRegex } from "./regex-tree.mjs";
import { joinExample } from "./rules.mjs";

export { joinExample };

const MAX_LENGTH = 1000;
const MAX_STEPS = 100000;
const SPLIT_AT = 2;
const PADDING = ["", "a", " "];
const UPPER = "SEDBFHJLNPRTVXZACGIKMOQUWY";
const LOWER = "acegikmoqsuwybdfhjlnprtvxz";
const DIGITS = "1234567890";
const PUNCTUATION = " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~\t\n\r";

const interleave = (...texts) => Array.from({ length: Math.max(...texts.map((text) => text.length)) }, (_, index) => texts.map((text) => text[index] ?? "").join("")).join("");
const PALETTE = [...new Set(interleave(UPPER, LOWER, DIGITS) + PUNCTUATION)];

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
    emit(parseRegex(tester.source, tester.unicode), state);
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
