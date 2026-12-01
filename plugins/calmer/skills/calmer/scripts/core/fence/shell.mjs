import { isAbsolute, resolve } from "node:path";
import { unwrap } from "../authority/unwrap.mjs";

const GIT_VERBS = new Set(["stash", "reset", "checkout"]);
const FOLDER_CHANGERS = new Set(["cd", "pushd", "popd"]);

function moved(folder, word) {
  if (word === undefined || word.unreadable || word.value.startsWith("~")) return null;
  if (isAbsolute(word.value)) return resolve(word.value);
  return folder === null ? null : resolve(folder, word.value);
}

function folderAfter(segment, folder) {
  if (segment.program.name === "popd") return null;
  const operands = segment.words.slice(1).filter((word) => !word.value.startsWith("-"));
  return operands.length === 1 ? moved(folder, operands[0]) : null;
}

const isTarget = (command) => command.tool === "git" && command.speculative !== true && !command.verbUnreadable && GIT_VERBS.has(command.verb);

function foldersOfUnit(call, cwd) {
  const found = [];
  const saved = [];
  let folder = cwd;
  for (const segment of call.segments) {
    if (segment.before === "(") saved.push(folder);
    if (FOLDER_CHANGERS.has(segment.program?.name)) folder = folderAfter(segment, folder);
    for (const command of segment.commands.filter(isTarget)) {
      const aimed = command.global.dirs.reduce(moved, folder);
      if (aimed !== null) found.push(aimed);
    }
    if (segment.after === ")" && saved.length > 0) folder = saved.pop();
  }
  return found;
}

export function aimedFolders(text, cwd) {
  return unwrap(text, { cwd }).units.filter((unit) => unit.call !== null).flatMap((unit) => foldersOfUnit(unit.call, cwd));
}
