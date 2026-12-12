import { indirectHolds } from "./indirect-forms.mjs";
import { arithmeticCommandHolds, groupsHold, holdsSubscriptVariable, lvalueHolds } from "./arith-subscript.mjs";
import { readPrompt } from "./prompt-value.mjs";
import { assignmentOf, wordsOf } from "./segments.mjs";
import { printExpandsPrompt } from "./zsh-prompt.mjs";

const PROMPT = /^(?:PS[0124]|PROMPT[24]?|RPROMPT2?|RPS[12]|SPROMPT)$/;
const INTEGER_FLAG = /^-[A-Za-z]*i/;
const DECLARERS = new Set(["declare", "typeset", "local", "readonly", "export", "integer"]);
const NAME_TAKERS = new Set(["read", "unset", "mapfile", "readarray"]);
const TESTERS = new Set(["test", "[", "[["]);
const COMPARATORS = new Set(["-eq", "-ne", "-lt", "-le", "-gt", "-ge"]);
const ARITHMETIC = /\$\(\(|\$\[|\(\(|\blet\b|-(?:eq|ne|lt|le|gt|ge)\b/;

const nameOf = (segment) => segment.program?.name ?? "";
const argsOf = (segment) => (segment.program === null ? [] : segment.words.slice(1));
const rawOf = (segment) => wordsOf(segment).map((word) => word.raw).join(" ");
const carriesGroup = (part) => (part.kind === "bare" || part.kind === "double") && groupsHold(part.text);

function variableTarget(args) {
  const at = args.findIndex((word) => word.value === "-v");
  return at >= 0 && at + 1 < args.length ? args[at + 1].value : null;
}

function targetsOf(segment) {
  const name = nameOf(segment);
  const args = argsOf(segment);
  if (name === "printf" || TESTERS.has(name)) {
    const target = variableTarget(args);
    return target === null ? [] : [target];
  }
  return NAME_TAKERS.has(name) || DECLARERS.has(name) ? args.map((word) => word.value) : [];
}

const letHolds = (segment) => nameOf(segment) === "let" && argsOf(segment).some((word) => holdsSubscriptVariable(word.value));

function comparisonHolds(segment) {
  if (nameOf(segment) !== "[[") return false;
  const args = argsOf(segment);
  return args.some((word, at) => COMPARATORS.has(word.value) && [args[at - 1], args[at + 1]].some((operand) => operand !== undefined && holdsSubscriptVariable(operand.value)));
}

function integerNames(segment) {
  const name = nameOf(segment);
  const args = argsOf(segment);
  if (!DECLARERS.has(name) || !(name === "integer" || args.some((word) => INTEGER_FLAG.test(word.value)))) return [];
  return args.filter((word) => !word.value.startsWith("-")).map((word) => word.value.replace(/=.*$/s, ""));
}

function assignmentsOf(segment) {
  const declared = DECLARERS.has(nameOf(segment)) ? argsOf(segment).map((word) => assignmentOf(word, "declare")).filter((found) => found !== null) : [];
  return [...segment.vars, ...declared];
}

const setsPromptFromText = (segment) => (nameOf(segment) === "printf" || nameOf(segment) === "read") && targetsOf(segment).some((target) => PROMPT.test(target));

export function residueOf(call) {
  const holds = [];
  const subs = [];
  const integers = new Set();
  const arithmetic = ARITHMETIC.test(call.text);
  if (arithmeticCommandHolds(call.text)) holds.push("arithmetic command");
  for (const segment of call.segments) {
    if (wordsOf(segment).some((word) => word.parts.some(carriesGroup))) holds.push(rawOf(segment));
    if (letHolds(segment) || comparisonHolds(segment) || targetsOf(segment).some(lvalueHolds) || setsPromptFromText(segment) || printExpandsPrompt(nameOf(segment), argsOf(segment))) holds.push(rawOf(segment));
    for (const name of integerNames(segment)) integers.add(name);
    for (const assignment of assignmentsOf(segment)) {
      if ((arithmetic || integers.has(assignment.name)) && holdsSubscriptVariable(assignment.value)) holds.push(assignment.raw);
      if (!PROMPT.test(assignment.name)) continue;
      const reading = readPrompt(assignment);
      subs.push(...reading.subs);
      if (reading.hold) holds.push(assignment.raw);
    }
  }
  for (const heredoc of call.heredocs) if (groupsHold(String(heredoc.body ?? ""))) holds.push("here-document");
  holds.push(...indirectHolds(call));
  return { holds, subs };
}
