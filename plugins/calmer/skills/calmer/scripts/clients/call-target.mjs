import { basename, dirname, resolve } from "node:path";
import { unwrap } from "../core/authority/unwrap.mjs";

const FOLDER_VARIABLES = new Set(["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR"]);
const REPOSITORY_VARIABLE = "GH_REPO";
const REROUTING_VARIABLE = /^(?:GIT_CONFIG_(?:COUNT|GLOBAL|SYSTEM|NOSYSTEM|PARAMETERS|KEY_\d+|VALUE_\d+)|HOME|XDG_CONFIG_HOME)$/;
const BUILT_BY_SHELL = /^$|^~|[$`\\*?[\]{}]/;
const FOLDER_FLAG = /^--(?:git-dir|work-tree)(?:=(.*))?$/;
const UNREAD_CODES = new Set(["unparsable", "depth-exceeded"]);

export const isBuilt = (word) => word.unreadable === true || word.dynamic === true || BUILT_BY_SHELL.test(word.value);
const folderOf = (path) => (basename(path) === ".git" ? dirname(path) : path);

function flagFolders(words) {
  const found = [];
  words.forEach((word, at) => {
    const match = FOLDER_FLAG.exec(word.value);
    if (match === null) return;
    found.push(match[1] === undefined ? words[at + 1] ?? { value: "" } : { value: match[1], unreadable: word.unreadable });
  });
  return found;
}

function readSegment(segment, found, cwd) {
  const place = (into, word, resolved) => {
    if (isBuilt(word)) found.unresolved = true;
    else into.add(resolved(word.value));
  };
  for (const variable of segment.vars ?? []) {
    if (REROUTING_VARIABLE.test(variable.name)) found.unresolved = true;
    else if (FOLDER_VARIABLES.has(variable.name)) place(found.dirs, variable, (value) => folderOf(resolve(cwd, value)));
    else if (variable.name === REPOSITORY_VARIABLE) place(found.repos, variable, (value) => value);
  }
  if (segment.program?.name === "git") for (const word of flagFolders(segment.words ?? [])) place(found.dirs, word, (value) => folderOf(resolve(cwd, value)));
}

function readCall(text, cwd, found) {
  const read = unwrap(text, { cwd });
  if (read.unresolved.some((entry) => UNREAD_CODES.has(entry.code))) found.unresolved = true;
  for (const unit of read.units) for (const segment of unit.call?.segments ?? []) readSegment(segment, found, cwd);
}

export function redirectsOf(text, cwd) {
  const found = { dirs: new Set(), repos: new Set(), unresolved: false };
  if (typeof text === "string" && text !== "") {
    const base = typeof cwd === "string" && cwd !== "" ? cwd : process.cwd();
    try {
      readCall(text, base, found);
    } catch {
      found.unresolved = true;
    }
  }
  return { dirs: [...found.dirs], repos: [...found.repos], unresolved: found.unresolved };
}
