import { realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

export const absoluteOf = (path, base) => {
  if (isAbsolute(path)) return resolve(path);
  return typeof base === "string" && isAbsolute(base) ? resolve(base, path) : null;
};

export function physical(path) {
  const rest = [];
  let current = path;
  for (;;) {
    try {
      return join(realpathSync(current), ...rest);
    } catch {
      const parent = dirname(current);
      if (parent === current) return path;
      rest.unshift(basename(current));
      current = parent;
    }
  }
}

const isFolder = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

export function nearestFolder(path) {
  let current = path;
  while (!isFolder(current)) {
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
  return current;
}

export const folderOfFile = (file) => nearestFolder(dirname(physical(file)));

export const folderOfFolder = (folder) => nearestFolder(physical(folder));
