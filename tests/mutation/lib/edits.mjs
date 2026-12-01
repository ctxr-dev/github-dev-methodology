import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";

const isText = (value) => typeof value === "string";

function kindsOf(edit) {
  return [
    isText(edit.find) || isText(edit.replace) ? "replace" : null,
    isText(edit.create) ? "create" : null,
    edit.remove === true ? "remove" : null,
  ].filter((kind) => kind !== null);
}

export function editProblems(edit) {
  if (typeof edit !== "object" || edit === null || Array.isArray(edit)) return ["an edit must be an object"];
  if (!isText(edit.file) || edit.file === "") return ["an edit names no file"];
  const kinds = kindsOf(edit);
  if (kinds.length !== 1) return [`the edit of ${edit.file} must do exactly one of: replace text, create a file, remove a file`];
  if (kinds[0] === "replace" && (!isText(edit.find) || edit.find === "" || !isText(edit.replace))) {
    return [`the edit of ${edit.file} needs a find text that is not empty and a replace text`];
  }
  return [];
}

const occurrences = (text, find) => text.split(find).length - 1;

function replaceText(path, edit) {
  if (!existsSync(path)) return `${edit.file}: the file does not exist`;
  const text = readFileSync(path, "utf8");
  const count = occurrences(text, edit.find);
  if (count !== 1) return `${edit.file}: the find text occurs ${count} times, and it must occur exactly once`;
  if (edit.replace === edit.find) return `${edit.file}: the replacement equals the find text, so nothing changes`;
  writeFileSync(path, text.replace(edit.find, () => edit.replace));
  return null;
}

function createFile(path, edit) {
  if (existsSync(path)) return `${edit.file}: the file exists already, so it cannot be created`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, edit.create);
  return null;
}

function removeFile(path, edit) {
  if (!existsSync(path)) return `${edit.file}: the file does not exist, so it cannot be removed`;
  rmSync(path);
  return null;
}

const DOERS = { replace: replaceText, create: createFile, remove: removeFile };

export function applyEdits(dir, edits) {
  const root = resolve(dir);
  const touched = [];
  for (const edit of edits) {
    const shape = editProblems(edit);
    if (shape.length > 0) return { problems: shape, touched };
    const path = resolve(root, edit.file);
    if (!path.startsWith(root + sep)) return { problems: [`${edit.file}: the path must stay inside the tree`], touched };
    const problem = DOERS[kindsOf(edit)[0]](path, edit);
    if (problem !== null) return { problems: [problem], touched };
    touched.push(edit.file);
  }
  return { problems: [], touched };
}
