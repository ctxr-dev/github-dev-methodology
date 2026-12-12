import { isAbsolute, resolve } from "node:path";
import { foldCase, sameComponents, splitComponents, startsWithComponents } from "./path-glob.mjs";
import { ask } from "./reasons.mjs";
import { createPhysical, nativeRealpath } from "./resolve-path.mjs";
import { gitReadings, programSegments, valueOf, wordsOf } from "./rows-kit.mjs";

const UNRESOLVABLE = /[$`*?[\]{}\\]/;
const RECURSIVE_CLUSTER = /^-[A-Za-z]*[rR][A-Za-z]*$/;
const FIND_SKIPPED = /^-[HLPEXdsx]+$/;
const FIND_EXPRESSION_START = /^(?:-|\(|\)|!|,)/;
const REMOVING_PROGRAMS = ["rm", "rmdir", "find", "mv", "unlink", "trash", "trash-put", "shred", "rsync", "chmod", "chown", "chgrp"];
const DELETING_ALONE = new Set(["rmdir", "unlink", "trash", "trash-put", "shred"]);
const RECURSIVE_OWNERSHIP = new Set(["chmod", "chown", "chgrp"]);
const OWNERSHIP_RECURSIVE = /^(?:-[A-Za-z]*R[A-Za-z]*|--recursive)$/;
const RSYNC_DELETING = /^--(?:del|delete(?:-[a-z]+)?)(?:=.*)?$/;
const RSYNC_SOURCE_REMOVAL = /^--remove-(?:source|sent)-files$/;
const WORKTREE_VERBS = new Set(["remove", "move"]);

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
  const operands = operandsOf(words);
  const sources = words.some((word) => RSYNC_SOURCE_REMOVAL.test(word)) ? operands.slice(0, -1) : [];
  const destination = words.some((word) => RSYNC_DELETING.test(word)) ? operands.slice(-1) : [];
  return [...sources, ...destination];
}

function removedTargets(segment) {
  const words = wordsOf(segment);
  const rest = words.slice(1);
  const name = segment.program.name;
  if (name === "rm") return recursiveRemoval(rest) ? operandsOf(rest) : [];
  if (DELETING_ALONE.has(name)) return operandsOf(rest);
  if (name === "mv") return moveSources(rest);
  if (name === "rsync") return rsyncTargets(rest);
  if (RECURSIVE_OWNERSHIP.has(name)) return rest.some((word) => OWNERSHIP_RECURSIVE.test(word)) ? operandsOf(rest) : [];
  return name === "find" && words.includes("-delete") ? findTargets(words) : [];
}

function removesRoot(unit, context, fence) {
  const base = context.cwd ?? "/";
  return REMOVING_PROGRAMS.some((name) => programSegments(unit, name).some((segment) => fence.hits("removal", removedTargets(segment), base)));
}

export const rows = [
  {
    id: "worktree-removal",
    match(unit, context) {
      const fence = createFence(context);
      return changesWorktree(unit, context, fence) || removesRoot(unit, context, fence) || cleansAboveLease(unit, context, fence) ? ask("worktree-removal") : null;
    },
  },
];
