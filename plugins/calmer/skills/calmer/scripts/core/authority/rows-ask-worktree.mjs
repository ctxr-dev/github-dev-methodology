import { join, resolve } from "node:path";
import { ask } from "./reasons.mjs";
import { gitReadings, programSegments, valueOf, wordsOf } from "./rows-kit.mjs";

const UNRESOLVABLE = /[$`*?[\]{}\\]/;
const RECURSIVE_CLUSTER = /^-[A-Za-z]*[rR][A-Za-z]*$/;
const FIND_SKIPPED = /^-[HLPEXdsx]+$/;
const FIND_EXPRESSION_START = /^(?:-|\(|\)|!|,)/;

function rootsOf(context) {
  const facts = context.worktreeRoots;
  if (facts === undefined || facts === null) return { leased: [], all: [] };
  const leased = (facts.leased ?? []).map((root) => resolve(root));
  const main = typeof facts.main === "string" ? [resolve(facts.main)] : [];
  return { leased, all: [...leased, ...main] };
}

function resolveWord(word, base, context) {
  if (word === "~" || word.startsWith("~/")) return typeof context.home === "string" ? resolve(join(context.home, word.slice(1))) : null;
  return UNRESOLVABLE.test(word) ? null : resolve(base, word);
}

const hitsRoot = (words, base, context, roots) => words.some((word) => roots.includes(resolveWord(word, base, context)));

function forceCount(command) {
  return command.options.filter((option) => (option.form === "short" ? option.letter === "f" : typeof option.base === "string" && option.base.length > 0 && "force".startsWith(option.base))).length;
}

function baseOf(command, context) {
  return command.global.dirs.map(valueOf).reduce((base, dir) => resolve(base, dir), context.cwd ?? "/");
}

function removesWorktree(unit, context, roots) {
  return gitReadings(unit).some(({ command }) => {
    if (command.verb !== "worktree" || valueOf(command.operands[0] ?? "") !== "remove") return false;
    if (forceCount(command) >= 2) return true;
    return hitsRoot(command.operands.slice(1).map(valueOf), baseOf(command, context), context, roots.leased);
  });
}

function recursiveRemoval(words) {
  return words.some((word) => word === "--recursive" || RECURSIVE_CLUSTER.test(word));
}

function operandsOf(words) {
  const end = words.indexOf("--");
  const options = end < 0 ? words : words.slice(0, end);
  const after = end < 0 ? [] : words.slice(end + 1);
  return [...options.filter((word) => !word.startsWith("-")), ...after];
}

function findTargets(words) {
  let index = 1;
  while (index < words.length && FIND_SKIPPED.test(words[index])) index += 1;
  const rest = words.slice(index);
  const end = rest.findIndex((word) => FIND_EXPRESSION_START.test(word));
  const paths = end < 0 ? rest : rest.slice(0, end);
  return paths.length > 0 ? paths : ["."];
}

function deletedTargets(segment) {
  const words = wordsOf(segment);
  if (segment.program.name === "rm") return recursiveRemoval(words.slice(1)) ? operandsOf(words.slice(1)) : [];
  if (segment.program.name === "rmdir") return operandsOf(words.slice(1));
  return words.includes("-delete") ? findTargets(words) : [];
}

function deletesRoot(unit, context, roots) {
  const base = context.cwd ?? "/";
  return ["rm", "rmdir", "find"].some((name) => programSegments(unit, name).some((segment) => hitsRoot(deletedTargets(segment), base, context, roots.all)));
}

export const rows = [
  {
    id: "worktree-removal",
    match(unit, context) {
      const roots = rootsOf(context);
      return removesWorktree(unit, context, roots) || deletesRoot(unit, context, roots) ? ask("worktree-removal") : null;
    },
  },
];
