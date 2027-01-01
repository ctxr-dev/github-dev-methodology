import { isAbsolute, resolve } from "node:path";
import { foldCase, sameComponents, splitComponents, startsWithComponents } from "./path-glob.mjs";
import { ask } from "./reasons.mjs";
import { createPhysical, nativeRealpath } from "./resolve-path.mjs";
import { CANONICAL_PROGRAM, CP, GIO_VERBS, OWNERSHIP, READ_ONLY_PROGRAMS, RM, copyDestinations, fileOperand, mayRecurse, readRsync } from "./fence-argv.mjs";
import { gitReadings, segmentsOf, valueOf, wordsOf } from "./rows-kit.mjs";
import { WRAPPERS } from "./wrappers.mjs";

const UNRESOLVABLE = /[$`*?[\]{}\\]/;
const FIND_SKIPPED = /^-[HLPEXdsx]+$/;
const FIND_EXPRESSION_START = /^(?:-|\(|\)|!|,)/;
const REMOVING_PROGRAMS = ["rm", "rmdir", "find", "mv", "unlink", "trash", "trash-put", "shred", "rsync", "chmod", "chown", "chgrp"];
const DELETING_ALONE = new Set(["rmdir", "unlink", "trash", "trash-put", "shred"]);
const RECURSIVE_OWNERSHIP = new Set(["chmod", "chown", "chgrp"]);
const WORKTREE_VERBS = new Set(["remove", "move"]);
const ACL_PROGRAMS = ["setfacl", "chflags"];

const foldedParts = (parts) => parts.map(foldCase);
const foldedRoot = (root) => foldedParts(splitComponents(resolve(root)));
const isAbove = (target, root) => target.length < root.length && startsWithComponents(root, target);
const endsWithComponents = (root, parts) => parts.length > 0 && parts.length <= root.length && parts.every((part, at) => part === root[root.length - parts.length + at]);

function suffixPartsOf(word) {
  if (word === "" || word.startsWith("/") || word.startsWith("~") || UNRESOLVABLE.test(word)) return null;
  const parts = splitComponents(word);
  return parts.some((part) => part === "." || part === "..") ? null : foldedParts(parts);
}

const VERDICTS = {
  lease: (target, { leased }) => leased.some((root) => sameComponents(root, target) || isAbove(target, root)),
  into: (target, { leased }) => leased.some((root) => sameComponents(root, target) || startsWithComponents(target, root)),
  removal: (target, { leased, main }) => leased.some((root) => sameComponents(root, target) || isAbove(target, root)) || main.some((root) => sameComponents(root, target)),
  cleaning: (target, { leased }) => leased.some((root) => isAbove(target, root)),
  root: (target, { leased }) => leased.some((root) => sameComponents(root, target)),
};

function spelledPath(word, base, home) {
  if (word === "~" || word.startsWith("~/")) return typeof home === "string" ? `${home}/${word.slice(1)}` : null;
  if (UNRESOLVABLE.test(word)) return null;
  return isAbsolute(word) ? word : `${base}/${word}`;
}

function createFence(context) {
  const facts = context.worktreeRoots ?? { leased: [], main: null };
  const leased = facts.leased ?? [];
  const main = typeof facts.main === "string" ? [facts.main] : [];
  const physical = createPhysical(context.realpath ?? nativeRealpath);
  let folded = null;
  const rootsOf = () => (folded ??= { leased: leased.map(foldedRoot), main: main.map(foldedRoot) });
  const spellingsOf = (absolute) => [splitComponents(resolve(absolute)), physical(splitComponents(absolute))].map(foldedParts);
  return {
    armed: leased.length + main.length > 0,
    hits(kind, words, base) {
      if (leased.length + main.length === 0) return false;
      const verdict = VERDICTS[kind];
      return words.some((word) => {
        const absolute = spelledPath(word, base, context.home);
        return absolute !== null && spellingsOf(absolute).some((target) => verdict(target, rootsOf()));
      });
    },
    namesSuffix(words) {
      if (leased.length === 0) return false;
      return words.some((word) => {
        const parts = suffixPartsOf(word);
        return parts !== null && rootsOf().leased.some((root) => endsWithComponents(root, parts));
      });
    },
  };
}

function isNamed(option, letter, name) {
  if (option.form === "short") return option.letter === letter;
  return typeof option.base === "string" && option.base.length > 0 && name.startsWith(option.base);
}

const forceCount = (command) => command.options.filter((option) => isNamed(option, "f", "force")).length;
const isDryRun = (command) => command.options.some((option) => isNamed(option, "n", "dry-run"));

function baseOf(command, context) {
  return command.global.dirs.map(valueOf).reduce((base, dir) => resolve(base, dir), context.cwd ?? "/");
}

function changesWorktree(unit, context, fence) {
  return gitReadings(unit).some(({ command }) => {
    const verb = command.verb === "worktree" ? valueOf(command.operands[0] ?? "") : "";
    if (!WORKTREE_VERBS.has(verb)) return false;
    if (forceCount(command) >= 2) return true;
    const [source, destination] = command.operands.slice(1).map(valueOf);
    const base = baseOf(command, context);
    const named = source === undefined ? [] : [source];
    return fence.hits("lease", named, base) || fence.namesSuffix(named) || (verb === "move" && destination !== undefined && fence.hits("into", [destination], base));
  });
}

function cleansAboveLease(unit, context, fence) {
  return gitReadings(unit).some(({ command }) => {
    if (command.verb !== "clean" || forceCount(command) < 2 || isDryRun(command)) return false;
    const pathspecs = command.operands.map(valueOf);
    return fence.hits("cleaning", pathspecs.length > 0 ? pathspecs : ["."], baseOf(command, context));
  });
}

const keepsFiles = (command) => command.options.some((option) => isNamed(option, "", "cached"));

function removesTrackedRoot(unit, context, fence) {
  return gitReadings(unit).some(({ segment, command }) => {
    if (command.verb !== "rm" || isDryRun(command) || keepsFiles(command) || !isUnknownProgram(segment)) return false;
    return fence.hits("lease", command.operands.map(valueOf), baseOf(command, context));
  });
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

const isTargetDirectoryName = (name) => name.length > 0 && "target-directory".startsWith(name);
const takesMoveValue = (name) => isTargetDirectoryName(name) || (name.length > 1 && "suffix".startsWith(name));

function moveSources(words) {
  const operands = [];
  let targetDirectory = false;
  let optionsEnded = false;
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (optionsEnded || word === "-" || !word.startsWith("-")) operands.push(word);
    else if (word === "--") optionsEnded = true;
    else if (word.startsWith("--")) {
      const [name, ...attached] = word.slice(2).split("=");
      targetDirectory ||= isTargetDirectoryName(name);
      if (attached.length === 0 && takesMoveValue(name)) index += 1;
    } else {
      const letters = [...word.slice(1)];
      const valued = letters.findIndex((letter) => letter === "t" || letter === "S");
      if (valued >= 0) {
        targetDirectory ||= letters[valued] === "t";
        if (valued === letters.length - 1) index += 1;
      }
    }
  }
  return targetDirectory ? operands : operands.slice(0, -1);
}

function rsyncTargets(words) {
  const { operands, unknown, deleting, removesSources } = readRsync(words);
  if (!deleting && !removesSources) return [];
  if (unknown) return operands;
  return [...(removesSources ? operands.slice(0, -1) : []), ...(deleting ? operands.slice(-1) : [])];
}

function invocationOf(segment) {
  const words = wordsOf(segment);
  const name = segment.program.name;
  if (name !== "gio") return { name: CANONICAL_PROGRAM[name] ?? name, words };
  const verb = GIO_VERBS[words[1]];
  return verb === undefined ? { name, words } : { name: verb, words: [verb, ...words.slice(2).map(fileOperand)] };
}

function removedTargets({ name, words }) {
  const rest = words.slice(1);
  if (name === "rm") return mayRecurse(rest, RM) ? operandsOf(rest) : [];
  if (DELETING_ALONE.has(name)) return operandsOf(rest);
  if (name === "mv") return moveSources(rest);
  if (name === "rsync") return rsyncTargets(rest);
  if (RECURSIVE_OWNERSHIP.has(name)) return mayRecurse(rest, OWNERSHIP) ? operandsOf(rest) : [];
  return name === "find" && words.includes("-delete") ? findTargets(words) : [];
}

const containsRun = (words, run) => run.length > 0 && words.some((_, at) => run.every((word, offset) => words[at + offset] === word));
const KNOWN_EXEC_PROGRAMS = new Set([...REMOVING_PROGRAMS, ...WRAPPERS, ...READ_ONLY_PROGRAMS]);
const isUnknownProgram = (segment) => segment.program === null || !KNOWN_EXEC_PROGRAMS.has(invocationOf(segment).name);
const substituted = (targets, roots) => (roots === null ? targets : targets.flatMap((target) => (target === "{}" ? roots : [target])));

function rootsOfClause(parent, clauseUnit) {
  const clause = segmentsOf(clauseUnit).flatMap(wordsOf);
  const finds = segmentsOf(parent).filter((segment) => segment.program !== null && invocationOf(segment).name === "find").map(wordsOf);
  const owners = finds.filter((words) => containsRun(words, clause));
  return (owners.length > 0 ? owners : finds).flatMap(findTargets);
}

function execRoots(unit, context) {
  let current = unit;
  while (current?.wrapper) {
    const parent = context.units?.[current.parent];
    if (current.wrapper.name === "find") return parent === undefined ? null : rootsOfClause(parent, current);
    current = parent;
  }
  return null;
}

function removesRoot(unit, context, fence) {
  const base = context.cwd ?? "/";
  const roots = execRoots(unit, context);
  const removes = segmentsOf(unit).filter((segment) => segment.program !== null).map(invocationOf).some((call) => REMOVING_PROGRAMS.includes(call.name) && fence.hits("removal", substituted(removedTargets(call), roots), base));
  return removes || (roots !== null && segmentsOf(unit).some(isUnknownProgram) && fence.hits("cleaning", roots, base));
}

const callsOf = (unit) => segmentsOf(unit).filter((segment) => segment.program !== null).map(invocationOf);

function changesAclOfRoot(unit, context, fence) {
  return callsOf(unit).some(({ name, words }) => {
    const options = words.slice(1);
    return ACL_PROGRAMS.includes(name) && mayRecurse(options, OWNERSHIP) && fence.hits("lease", operandsOf(options), context.cwd ?? "/");
  });
}

function copiesOverRoot(unit, context, fence) {
  return callsOf(unit).some(({ name, words }) => {
    const options = words.slice(1);
    return name === "cp" && mayRecurse(options, CP) && fence.hits("root", copyDestinations(options), context.cwd ?? "/");
  });
}

const FENCED_PROGRAMS = new Set([...REMOVING_PROGRAMS, ...ACL_PROGRAMS, "cp"]);
const GIT_REMOVING_VERBS = new Set(["rm", "clean", "mv", "worktree"]);

function isFencedCall(segment) {
  const name = invocationOf(segment).name;
  return FENCED_PROGRAMS.has(name) || (name === "git" && segment.words.some((word) => GIT_REMOVING_VERBS.has(valueOf(word))));
}

function holdsUnexpandable(unit, context, fence) {
  if (!fence.armed) return false;
  return segmentsOf(unit).some((segment) => segment.program !== null && isFencedCall(segment) && segment.words.some((word) => word.flags.unexpandable === true));
}

const isDynamicWord = (word) => typeof word !== "string" && (word.flags.dollar || word.holdsLive || word.quotedVariable);
const isRecursive = (command) => command.options.some((option) => isNamed(option, "r", "recursive"));

function removesOrMovesWorkingCopy(command) {
  if (command.verb === "worktree") return WORKTREE_VERBS.has(valueOf(command.operands[0] ?? ""));
  return command.verb === "rm" && isRecursive(command) && !isDryRun(command) && !keepsFiles(command);
}

function holdsDynamicGitWord(unit) {
  return gitReadings(unit).some(({ command }) => removesOrMovesWorkingCopy(command) && [...command.global.words, ...command.operands].some(isDynamicWord));
}

function dynamicTargetsOf(call) {
  const options = call.words.slice(1);
  if (ACL_PROGRAMS.includes(call.name)) return mayRecurse(options, OWNERSHIP) ? operandsOf(options) : [];
  if (call.name === "cp") return mayRecurse(options, CP) ? copyDestinations(options) : [];
  return REMOVING_PROGRAMS.includes(call.name) ? removedTargets(call) : [];
}

const ASKED_BY_THE_WRITE_ROW = new Set(["rm", "rmdir", "unlink", "trash", "chmod", "chown", "cp", "rsync", "mv", "find"]);

function holdsDynamicProgramWord(unit) {
  return segmentsOf(unit).some((segment) => {
    if (segment.program === null || ASKED_BY_THE_WRITE_ROW.has(segment.program.name)) return false;
    const dynamic = new Set(segment.words.filter(isDynamicWord).map(valueOf));
    return dynamic.size > 0 && dynamicTargetsOf(invocationOf(segment)).some((target) => dynamic.has(target));
  });
}

const holdsDynamicWord = (unit, fence) => fence.armed && (holdsDynamicGitWord(unit) || holdsDynamicProgramWord(unit));

export const rows = [
  {
    id: "worktree-removal",
    match(unit, context) {
      const fence = createFence(context);
      return holdsUnexpandable(unit, context, fence) || holdsDynamicWord(unit, fence) || changesWorktree(unit, context, fence) || removesRoot(unit, context, fence) || changesAclOfRoot(unit, context, fence) || removesTrackedRoot(unit, context, fence) || copiesOverRoot(unit, context, fence) || cleansAboveLease(unit, context, fence) ? ask("worktree-removal") : null;
    },
  },
];
