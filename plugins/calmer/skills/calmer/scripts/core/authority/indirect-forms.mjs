import { assignmentOf, wordsOf } from "./segments.mjs";

const NAME_FORMS = new Set(["declare", "typeset", "local", "readonly", "export", "unset", "read", "integer"]);
const TESTERS = new Set(["test", "[", "[["]);
const READ_VALUES = new Set(["-p", "-t", "-n", "-N", "-d", "-u", "-i"]);
const VARIABLE = /^\$(?:([A-Za-z_][A-Za-z0-9_]*)|\{([A-Za-z_][A-Za-z0-9_]*)\})$/;
const NAMED_VARIABLE = /^\$(?:([A-Za-z_][A-Za-z0-9_]*)|\{([A-Za-z_][A-Za-z0-9_]*)\})(?:=.*)?$/s;
const INDIRECT = /\$\{!([A-Za-z_][A-Za-z0-9_]*)(\[[^\]]*\])?([^}]?)/g;
const INTEGER_FLAG = /^-[A-Za-z]*i/;
const NAMEREF_FLAG = /^-[A-Za-z]*n/;

const nameOf = (segment) => segment.program?.name ?? "";
const argsOf = (segment) => (segment.program === null ? [] : segment.words.slice(1));
const isLiteralSide = (word) => word.parts.every((part) => part.kind !== "single");
const variableIn = (value, pattern) => {
  const match = pattern.exec(value);
  return match === null ? null : (match[1] ?? match[2]);
};

function readable(name, values) {
  const value = values.get(name);
  return typeof value === "string" && !value.includes("[");
}

function indirectNames(word) {
  const found = [];
  for (const part of word.parts) {
    if (part.kind !== "bare" && part.kind !== "double") continue;
    for (const match of part.text.matchAll(INDIRECT)) {
      const [whole, name, subscript, next] = match;
      const after = part.text[match.index + whole.length];
      const listing = subscript === "[@]" || subscript === "[*]" || (subscript === undefined && (next === "*" || (next === "@" && after === "}")));
      if (!listing) found.push(subscript === undefined ? name : `${name}${subscript}`);
    }
  }
  return found;
}

function operandWords(segment) {
  const name = nameOf(segment);
  const args = argsOf(segment);
  if (name === "printf" || TESTERS.has(name)) {
    const at = args.findIndex((word) => word.value === "-v");
    return at >= 0 && at + 1 < args.length ? [args[at + 1]] : [];
  }
  if (!NAME_FORMS.has(name)) return [];
  const words = [];
  for (let at = 0; at < args.length; at += 1) {
    if (name === "read" && READ_VALUES.has(args[at].value)) at += 1;
    else if (!args[at].value.startsWith("-")) words.push(args[at]);
  }
  return words;
}

const namerefValues = (segment) => (NAME_FORMS.has(nameOf(segment)) && argsOf(segment).some((word) => NAMEREF_FLAG.test(word.value)) ? argsOf(segment).filter((word) => !word.value.startsWith("-")).map((word) => word.value.replace(/^[^=]*=/s, "")) : []);

function integerNames(segment) {
  const name = nameOf(segment);
  const args = argsOf(segment);
  if (!NAME_FORMS.has(name) || !(name === "integer" || args.some((word) => INTEGER_FLAG.test(word.value)))) return [];
  return args.filter((word) => !word.value.startsWith("-")).map((word) => word.value.replace(/=.*$/s, ""));
}

function assignmentsOf(segment) {
  const declared = NAME_FORMS.has(nameOf(segment)) ? argsOf(segment).map((word) => assignmentOf(word, "declare")).filter((found) => found !== null) : [];
  return [...segment.vars, ...declared];
}

export function indirectHolds(call) {
  const holds = [];
  const values = new Map();
  const integers = new Set();
  for (const segment of call.segments) {
    const held = (name) => name !== null && !readable(name, values);
    for (const name of integerNames(segment)) integers.add(name);
    const targets = [];
    for (const word of wordsOf(segment)) if (isLiteralSide(word)) targets.push(...indirectNames(word));
    for (const word of operandWords(segment)) if (isLiteralSide(word)) targets.push(variableIn(word.value, NAMED_VARIABLE));
    for (const value of namerefValues(segment)) targets.push(variableIn(value, VARIABLE));
    for (const assignment of assignmentsOf(segment)) if (integers.has(assignment.name) && isLiteralSide(assignment.word)) targets.push(variableIn(assignment.value, VARIABLE));
    if (targets.some(held)) holds.push(wordsOf(segment).map((word) => word.raw).join(" "));
    for (const assignment of assignmentsOf(segment)) values.set(assignment.name, assignment.word.expands || assignment.append ? null : assignment.value);
    if (nameOf(segment) === "read" || nameOf(segment) === "mapfile" || nameOf(segment) === "readarray") for (const word of operandWords(segment)) values.set(word.value, null);
  }
  return holds;
}
