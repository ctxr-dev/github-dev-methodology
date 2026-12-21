import { parseArgv } from "./argv-forms.mjs";
import { longNameResolver } from "./send-names.mjs";

const REMOTE_SCHEME = /^[a-z][a-z0-9+.-]*:[/][/]/i;
const REMOTE_HOST = /^(?:[^\s/@:]+@)?[^\s/:]+:/;
export const isRemoteOperand = (word) => REMOTE_SCHEME.test(word) || REMOTE_HOST.test(word);

function holds(condition, parsed, program) {
  if (condition.always === true) return true;
  if (condition.optionAny !== undefined) return parsed.options.some((option) => condition.optionAny.includes(option.name));
  if (condition.header !== undefined) return parsed.options.some((option) => condition.header.includes(option.name) && String(option.value ?? "").toLowerCase().startsWith(condition.prefix));
  if (condition.remoteOperand === true) return parsed.operands.some(isRemoteOperand);
  if (condition.verbNotIn !== undefined) return !condition.verbNotIn.includes(parsed.operands[0]);
  if (condition.sequences !== undefined) {
    const toolchain = program === "cargo" && parsed.operands[0]?.startsWith("+") === true;
    const lead = [program, ...(toolchain ? parsed.operands.slice(1) : parsed.operands)];
    return condition.sequences.some((sequence) => sequence.every((word, index) => lead[index] === word));
  }
  return false;
}

export function matchSendForm(words, forms) {
  const program = words[0];
  for (const form of forms) {
    if (!form.programs.includes(program)) continue;
    if (program === "git" && words[1] !== form.verb) continue;
    const parsed = parseArgv(words.slice(program === "git" ? 2 : 1), { valueOptions: form.valueOptions, longName: longNameResolver(form) });
    if (form.when.some((condition) => holds(condition, parsed, program))) return { id: form.id, class: form.class };
  }
  return null;
}

function verbWords(form, program) {
  const words = new Set();
  for (const condition of form.when) for (const sequence of condition.sequences ?? []) if (sequence[0] === program) words.add(sequence[sequence.length - 1]);
  return words;
}

function leadingUnknownOption(args, takesValue) {
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at];
    if (word === "--" || !/^-./.test(word)) return false;
    const name = word.replace(/^--?/, "").replace(/=.*$/s, "");
    if (!takesValue.has(name)) return true;
    if (!word.includes("=")) at += 1;
  }
  return false;
}

export function unlocatedVerb(words, forms) {
  const form = forms.find((entry) => entry.probe === true && entry.programs.includes(words[0]));
  if (form === undefined || matchSendForm(words, forms) !== null) return false;
  const parsed = parseArgv(words.slice(1), { valueOptions: form.valueOptions, longName: longNameResolver(form) });
  const verbs = verbWords(form, words[0]);
  return parsed.options.some((option) => verbs.has(option.value)) || leadingUnknownOption(words.slice(1), new Set(form.valueOptions));
}
