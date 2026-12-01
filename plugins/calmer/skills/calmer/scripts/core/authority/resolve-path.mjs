import { realpathSync } from "node:fs";
import { joinComponents, splitComponents } from "./path-glob.mjs";

export function nativeRealpath(path) {
  try {
    return realpathSync.native(path);
  } catch {
    return null;
  }
}

export function createPhysical(realpath = nativeRealpath) {
  const cache = new Map();

  const real = (path) => {
    if (!cache.has(path)) {
      let found = null;
      try {
        found = realpath(path) ?? null;
      } catch {
        found = null;
      }
      cache.set(path, found);
    }
    return cache.get(path);
  };

  const longestPrefix = (components) => {
    for (let length = components.length; length >= 0; length -= 1) {
      const found = real(joinComponents(components.slice(0, length)));
      if (found !== null) return [...splitComponents(found), ...components.slice(length)];
    }
    return components;
  };

  const stepwise = (components) => {
    let current = [];
    for (const part of components) {
      if (part === ".") continue;
      if (part === "..") {
        current.pop();
        continue;
      }
      current.push(part);
      const found = real(joinComponents(current));
      if (found !== null) current = splitComponents(found);
    }
    return current;
  };

  return (components) => (components.includes("..") ? stepwise(components) : longestPrefix(components.filter((part) => part !== ".")));
}
