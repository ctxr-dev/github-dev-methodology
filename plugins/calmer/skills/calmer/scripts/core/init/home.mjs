import { existsSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { defaultHome, readSentinel, sentinelPath } from "../paths.mjs";

export const NOT_FROM_CLIENT = "Calmer is not set up on this machine yet, and it does not write its home file from inside an agent: run calmer init in your own terminal once.";
export const NOTHING_WRITTEN = "Nothing was written.";
export const homeQuestion = (folder) => `Calmer will keep its settings in ${folder} instead of ~/.calmer. Continue? [y/N]`;
export const settingsRefusal = (folder) => `Calmer will not use ${folder} as its home: it already holds a config.json that this command did not write. Use a folder that is empty or does not exist, or run calmer init without CALMER_HOME to use ~/.calmer. If these are your own settings and you lost the pointer to them, move the folder aside, run calmer init with CALMER_HOME set to the same path, and copy config.json back. ${NOTHING_WRITTEN}`;
export const occupiedRefusal = (folder) => `Calmer will not use ${folder} as its home: it is not empty. Use a folder that is empty or does not exist, or run calmer init without CALMER_HOME to use ~/.calmer. ${NOTHING_WRITTEN}`;
export const relativeRefusal = `CALMER_HOME must be an absolute folder. ${NOTHING_WRITTEN}`;

export function realpathOf(path) {
  let existing = resolve(path);
  const tail = [];
  while (!existsSync(existing) && dirname(existing) !== existing) {
    tail.unshift(basename(existing));
    existing = dirname(existing);
  }
  return join(realpathSync(existing), ...tail);
}

export function folderVerdict(folder) {
  if (!existsSync(folder)) return "ok";
  const names = readdirSync(folder);
  if (names.length === 0) return "ok";
  return names.includes("config.json") ? "settings" : "occupied";
}

const refused = (line) => ({ status: "refused", home: null, lines: [line] });

async function confirmed(home, ask) {
  return (await ask(homeQuestion(home))) === true;
}

export async function establishHome({ account, env = {}, isTerminal, ancestor, atomic, ask, judge = folderVerdict }) {
  const sentinel = readSentinel(account);
  if (sentinel.state === "ok") return { status: "kept", home: sentinel.home, lines: [] };
  if (ancestor !== null || isTerminal !== true) return refused(NOT_FROM_CLIENT);
  const standard = realpathOf(defaultHome(account));
  const wanted = sentinel.state === "legacy" ? standard : (env.CALMER_HOME ?? standard);
  if (!isAbsolute(wanted)) return refused(relativeRefusal);
  const home = realpathOf(wanted);
  if (home !== standard) {
    const verdict = judge(home);
    if (verdict === "settings") return refused(settingsRefusal(home));
    if (verdict !== "ok") return refused(occupiedRefusal(home));
    if (!(await confirmed(home, ask))) return { status: "declined", home, lines: [NOTHING_WRITTEN] };
  }
  const path = sentinelPath(account);
  if (sentinel.state === "missing") atomic.createExclusive("sentinel", path, Buffer.from(`${home}\n`));
  else await atomic.writeKind("sentinel", path, `${home}\n`);
  return { status: sentinel.state === "legacy" ? "migrated" : "written", home, lines: [] };
}
