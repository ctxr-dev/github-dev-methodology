import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { homeTree, readSentinel } from "../paths.mjs";

export const SETTINGS_STATE = Object.freeze({ never: "never-configured", configured: "configured", vanished: "vanished" });

const MISSING_CODES = new Set(["ENOENT", "ENOTDIR"]);

function unlessMissing(read, whenMissing) {
  try {
    return read();
  } catch (error) {
    if (MISSING_CODES.has(error.code)) return whenMissing;
    throw error;
  }
}

const isFile = (path) => unlessMissing(() => statSync(path).isFile(), false);

function holdsFileBelow(folder) {
  const entries = unlessMissing(() => readdirSync(folder, { withFileTypes: true }), []);
  return entries.some((entry) => (entry.isDirectory() ? holdsFileBelow(join(folder, entry.name)) : entry.isFile()));
}

export function homeHoldsSettings(home) {
  const tree = homeTree(home);
  return isFile(tree.config) || holdsFileBelow(tree.repos);
}

export function loadSettingsState({ account, sentinel = readSentinel, holdsSettings = homeHoldsSettings }) {
  const found = sentinel(account);
  if (found.state === "missing") return { state: SETTINGS_STATE.never, home: null };
  if (found.state !== "ok") return { state: SETTINGS_STATE.vanished, home: null };
  return { state: holdsSettings(found.home) ? SETTINGS_STATE.configured : SETTINGS_STATE.vanished, home: found.home };
}
