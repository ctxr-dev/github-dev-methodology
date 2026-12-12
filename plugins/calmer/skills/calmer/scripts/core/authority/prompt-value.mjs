import { groupsHold } from "./arith-subscript.mjs";
import { nestedSubstitutions } from "./scan.mjs";

const isOctal = (c) => c >= "0" && c <= "7";

export function decodePrompt(text) {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    const next = text[i + 1];
    if (c !== "\\" || next === undefined) out += c;
    else if (isOctal(next)) {
      let end = i + 1;
      while (end < text.length && end < i + 4 && isOctal(text[end])) end += 1;
      out += String.fromCharCode(Number.parseInt(text.slice(i + 1, end), 8));
      i = end - 1;
    } else if (next === "[" || next === "]") i += 1;
    else if (next === "$" || next === "\\") {
      out += next;
      i += 1;
    } else out += c;
  }
  return out;
}

const readsExactly = (word) => word.subs.length === 0 && !word.flags.dollar && !word.flags.backtick && !word.flags.param && !word.parts.some((part) => part.kind === "double" && part.hasDollar);

export function readPrompt(assignment) {
  if (!readsExactly(assignment.word)) return { subs: [], hold: true };
  const text = decodePrompt(assignment.value);
  return { subs: nestedSubstitutions(text), hold: groupsHold(text) };
}
