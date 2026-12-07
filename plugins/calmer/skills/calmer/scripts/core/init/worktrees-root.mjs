import { existsSync, readdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { setKey } from "../config/layers.mjs";
import { WORKTREES_ROOT_KEY, defaultWorktreesRoot, legacyWorktreesRoot, realpathOf, recordedWorktreesRoot, worktreesRootOverlap } from "../paths.mjs";

export const rootQuestion = (folder) => `Where should Calmer keep the working copies it makes? Press Enter for ${folder}, a folder you can see in your file manager, or type another folder:`;
export const rootLine = (root) => `Calmer keeps its working copies in ${root}.`;
export const legacyLine = (folder) => `Calmer keeps using ${folder} for working copies, because some already live there. They stay where they are. Nothing was moved.`;
export const relativeRootRefusal = "The folder for working copies must be an absolute path, or start with ~. Nothing was written.";
export const overlapRootRefusal = (home) => `The folder for working copies must not overlap the Calmer home (${home}): choose a folder that is not inside it and does not hold it. Nothing was written.`;

const holdsWork = (folder) => existsSync(folder) && readdirSync(folder).length > 0;

function expand(answer, account) {
  if (answer === "~") return account;
  return answer.startsWith("~/") ? join(account, answer.slice(2)) : answer;
}

export async function establishWorktreesRoot({ account, home, isTerminal, ancestor, askRoot, atomic, registry }) {
  const legacy = legacyWorktreesRoot(home);
  const recorded = recordedWorktreesRoot(home);
  if (recorded !== null) return { status: "kept", root: recorded, lines: [] };
  if (ancestor !== null || isTerminal !== true) return { status: "skipped", root: legacy, lines: [] };
  if (holdsWork(legacy)) return { status: "legacy", root: legacy, lines: [legacyLine(legacy)] };
  const standard = defaultWorktreesRoot(account);
  const answer = String(await askRoot(rootQuestion(standard))).trim();
  const wanted = answer === "" ? standard : expand(answer, account);
  if (!isAbsolute(wanted)) return { status: "refused", root: legacy, lines: [relativeRootRefusal] };
  const root = realpathOf(wanted);
  if (worktreesRootOverlap(home, root) !== null) return { status: "refused", root: legacy, lines: [overlapRootRefusal(home)] };
  await setKey({ home, scope: "global", identity: null, atomic, registry, key: WORKTREES_ROOT_KEY, value: root });
  return { status: "written", root, lines: [rootLine(root)] };
}
