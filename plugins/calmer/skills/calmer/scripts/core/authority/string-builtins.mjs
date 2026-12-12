import { echoedTexts, printfTexts } from "./printed-text.mjs";
import { compoundAssignmentEnd } from "./scan.mjs";
import { tokenize } from "./tokenize.mjs";

const STDIN_PATH = /^(?:\/dev\/stdin|\/dev\/fd\/\d+|\/proc\/(?:self|\d+)\/fd\/\d+)$/;
const PRODUCERS = new Set(["echo", "printf", "cat"]);
const TABLE_ASSIGNMENT = /(?:^|[\s;&|(])(?:functions|aliases|saliases|galiases)(?:\[[^\]]*\])?\+?=/g;

const rawOf = (words) => words.map((word) => word.raw).join(" ");
const valuesOf = (words) => words.map((word) => word.value).join(" ");
const text = (via, body) => ({ type: "text", via, text: body });
const wordList = (via, body) => text(via, `echo ${body}`);
const hold = (detail) => ({ type: "hold", code: "unresolved-carrier", detail });

function parse(args, valueLetters) {
  const found = { letters: [], values: [], operands: [] };
  for (let i = 0; i < args.length; i += 1) {
    const value = args[i].value;
    if (value === "--") {
      found.operands.push(...args.slice(i + 1));
      break;
    }
    if (!/^-[^-]/.test(value)) {
      found.operands.push(args[i]);
      continue;
    }
    for (let at = 1; at < value.length; at += 1) {
      const letter = value[at];
      found.letters.push(letter);
      if (!valueLetters.includes(letter)) continue;
      const attached = value.slice(at + 1);
      if (attached !== "") found.values.push({ letter, value: attached });
      else if (i + 1 < args.length) {
        i += 1;
        found.values.push({ letter, value: args[i].value });
      }
      break;
    }
  }
  return found;
}

const valuesOfLetter = (found, wanted) => found.values.filter(({ letter }) => letter === wanted).map(({ value }) => value);

function completion(args) {
  const found = parse(args, "AGWFCXPSo");
  return [...valuesOfLetter(found, "W").map((value) => wordList("compgen -W", value)), ...valuesOfLetter(found, "C").map((value) => text("compgen -C", value))];
}

const callback = (args) => valuesOfLetter(parse(args, "dnOsuCc"), "C").map((value) => text("mapfile -C", value));

function jobs(args) {
  let at = 0;
  let executes = false;
  for (; at < args.length; at += 1) {
    const value = args[at].value;
    if (value === "--") {
      at += 1;
      break;
    }
    if (!/^-[^-]/.test(value)) break;
    if (value.includes("x")) executes = true;
  }
  return executes && at < args.length ? [text("jobs -x", rawOf(args.slice(at)))] : [];
}

function fc(args) {
  const found = parse(args, "et");
  const edits = valuesOfLetter(found, "e").map((value) => (value === "-" ? hold("fc -e -") : text("fc -e", value)));
  return found.letters.includes("s") ? [...edits, hold("fc -s")] : edits;
}

const emulate = (args) => valuesOfLetter(parse(args, "c"), "c").map((value) => text("emulate -c", value));

function zargs(args) {
  const marks = args.flatMap((word, at) => (word.value === "--" ? [at] : []));
  if (marks.length === 0) return [];
  const rest = args.slice(marks[Math.min(1, marks.length - 1)] + 1);
  return rest.length > 0 ? [text("zargs", rawOf(rest))] : [];
}

function zstyle(args) {
  const found = parse(args, "");
  return found.letters.includes("e") && found.operands.length > 2 ? [text("zstyle -e", valuesOf(found.operands.slice(2)))] : [];
}

function zmv(args) {
  const operands = parse(args, "pPo").operands;
  return operands.length > 1 ? [wordList("zmv", operands.at(-1).value)] : [];
}

function regexpReplace(args) {
  const operands = parse(args, "").operands;
  return operands.length > 2 ? [wordList("regexp-replace", operands[2].value)] : [];
}

function redirected(segment) {
  const heredoc = segment.redirects.find((redirect) => redirect.heredoc !== null && (redirect.fd === null || redirect.fd === "0"));
  if (heredoc !== undefined) return [heredoc.heredoc.body];
  const here = segment.redirects.find((redirect) => redirect.op === "<<<" && redirect.target !== null);
  return here === undefined ? [] : [here.target.value];
}

function printedLines(name, args) {
  if (name === "echo") return echoedTexts(args);
  if (name !== "printf") return [];
  return printfTexts(args) ?? null;
}

function produced(segment) {
  const name = segment.program?.name ?? "";
  if (!PRODUCERS.has(name)) return [];
  const lines = printedLines(name, segment.words.slice(1));
  const found = [...redirected(segment), ...(lines ?? [])].filter((body) => body.trim() !== "").map((body) => text("source stdin", body));
  return lines === null ? [...found, hold("printf conversion")] : found;
}

function fed({ stdin, previous }) {
  const found = [];
  if (stdin !== null) found.push(text("source stdin", stdin.text));
  if (previous !== null) found.push(...produced(previous));
  return found.length > 0 ? found : [hold("source of standard input")];
}

const fedText = (segment, at) => redirected(segment).length > 0 || (at > 0 && segment.before === "|");

function substituted(target) {
  const found = [];
  for (const sub of target.subs.filter((item) => item.kind === "<(" || item.kind === "=(")) {
    tokenize(sub.text).segments.forEach((segment, at) => {
      const texts = produced(segment);
      found.push(...texts);
      if (texts.length === 0 && fedText(segment, at)) found.push(hold("source of generated text"));
    });
  }
  return found;
}

function source(args, context) {
  const target = parse(args, "p").operands[0];
  if (target === undefined) return [];
  if (STDIN_PATH.test(target.value)) return fed(context);
  if (target.value.startsWith("=(")) return substituted(target);
  return target.value.startsWith("<(") ? substituted(target) : [];
}

const READERS = new Map([
  ["compgen", completion],
  ["complete", completion],
  ["mapfile", callback],
  ["readarray", callback],
  ["jobs", jobs],
  ["fc", fc],
  ["emulate", emulate],
  ["zargs", zargs],
  ["zstyle", zstyle],
  ["zmv", zmv],
  ["zcp", zmv],
  ["zln", zmv],
  ["regexp-replace", regexpReplace],
  ["source", source],
  [".", source],
]);

export const isStringBuiltin = (name) => READERS.has(name);

export const builtinActions = (name, segment, context) => READERS.get(name)(segment.words.slice(1), context);

export function assignedTexts(callText) {
  const found = [];
  for (const match of callText.matchAll(TABLE_ASSIGNMENT)) {
    const at = match.index + match[0].length;
    if (callText[at] === "(") {
      const end = compoundAssignmentEnd(callText, at);
      const inner = callText.slice(at + 1, end < 0 ? callText.length : end - 1);
      for (const segment of tokenize(`echo ${inner}`).segments) found.push(...segment.words.slice(segment === undefined ? 0 : 1).map((word) => word.value));
    } else found.push(...tokenize(`echo ${callText.slice(at)}`).segments.slice(0, 1).flatMap((segment) => segment.words.slice(1, 2).map((word) => word.value)));
  }
  return found.filter((body) => body !== "");
}
