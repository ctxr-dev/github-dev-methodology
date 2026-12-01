import { startsWithComponents } from "./path-glob.mjs";
import { askHit } from "./protected-reasons.mjs";

const DIRECTORY_VERBS = new Set(["cd", "pushd", "popd"]);
const STACK_INDEX = /^[+-]\d+$/;
const EXPLICIT_START = /^(\/|\.\/|\.\.\/|~)/;

function operandsOf(words) {
  const operands = [];
  let ended = false;
  for (const word of words.slice(1)) {
    if (!ended && word.value === "--") ended = true;
    else if (!ended && word.value.startsWith("-") && word.value.length > 1 && !STACK_INDEX.test(word.value)) continue;
    else operands.push(word);
  }
  return operands;
}

function staysBelow(source, kit) {
  if (kit.cwdComponents === null) return false;
  const targets = kit.resolveWhole(source);
  if (targets.length === 0) return true;
  const [target] = targets;
  return target.kind === "path" && target.alternatives.every((alternative) => !alternative.pattern && startsWithComponents(alternative.components, kit.cwdComponents));
}

const isBareName = (word) => !EXPLICIT_START.test(word.value) && word.value !== "." && word.value !== "..";
const cdpathSet = (view, kit) => kit.cdpath || view.eff.vars.some((variable) => variable.name === "CDPATH" && variable.value !== "");

function changesOutside(view, kit) {
  const { name, words } = view.eff;
  if (name === "popd") return true;
  const operands = operandsOf(words);
  if (operands.length === 0 || operands.length > 1) return true;
  const [operand] = operands;
  if (operand.value === "-" || (name === "pushd" && STACK_INDEX.test(operand.value))) return true;
  if (isBareName(operand) && cdpathSet(view, kit)) return true;
  return !staysBelow(operand, kit);
}

const wrapperTarget = (dir) => (dir.attached === null ? dir.word : { raw: dir.attached, plain: true });

export function directoryHits(view, unit, kit) {
  const verb = DIRECTORY_VERBS.has(view.eff.name) && changesOutside(view, kit);
  const wrapped = view.eff.dirs.some((dir) => !staysBelow(wrapperTarget(dir), kit));
  return verb || wrapped ? [askHit("directory-change", unit.id)] : [];
}
