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
