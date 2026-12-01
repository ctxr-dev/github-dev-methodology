import { FolderError, loadFolder } from "../data.mjs";
import { checkRow } from "./rows.mjs";

export const COPY_FOLDER = "copy/";

export class RegistryError extends Error {
  constructor(problems) {
    super(`calmer: the registry is invalid:\n${problems.join("\n")}`);
    this.name = "RegistryError";
    this.problems = problems;
  }
}

function checkFile(value, where) {
  if (where.startsWith(COPY_FOLDER)) return [];
  if (!Array.isArray(value)) return ["a registry file must be an array of key rows"];
  return value.flatMap((row, index) => checkRow(row, `row ${index}`));
}

function readEntries(dir, options) {
  try {
    return loadFolder(dir, { schema: checkFile, ...options });
  } catch (error) {
    if (error instanceof FolderError) throw new RegistryError(error.problems);
    throw error;
  }
}

export function loadRegistry(dir, options = {}) {
  const loaded = readEntries(dir, options);
  const rows = new Map();
  const files = new Map();
  const problems = [];
  for (const { file, value } of loaded.entries) {
    if (file.startsWith(COPY_FOLDER)) continue;
    for (const row of value) {
      if (rows.has(row.id)) problems.push(`the key id ${row.id} is defined in both ${files.get(row.id)} and ${file}`);
      else {
        rows.set(row.id, row);
        files.set(row.id, file);
      }
    }
  }
  if (problems.length > 0) throw new RegistryError(problems);
  return Object.freeze({ rows, files, digest: loaded.digest });
}
