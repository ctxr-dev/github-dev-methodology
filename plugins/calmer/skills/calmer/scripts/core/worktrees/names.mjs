import { refProblem } from "../naming/refname.mjs";

export const LOCK_WORD = "calmer";
export const lockReasonOf = (key) => `${LOCK_WORD} key=${key}`;
export const isOwnLock = (reason) => typeof reason === "string" && reason.startsWith(`${LOCK_WORD} key=`);
export const isCalmerLock = (reason) => typeof reason === "string" && reason.startsWith(LOCK_WORD);
export const branchLabel = (branch) => branch ?? "(detached)";

export function checkRefName(name) {
  const text = String(name ?? "");
  if (text === "") return "a name cannot be empty";
  if (text.startsWith("-")) return `"${text}" starts with a dash, so git could read it as an option`;
  const problem = refProblem(text);
  return problem === null ? null : `"${text}" is not a valid branch name: ${problem}`;
}

export function folderOf(name) {
  const folder = String(name).replaceAll("/", "-");
  if (folder === "" || folder === "." || folder === "..") throw new Error(`calmer: "${name}" cannot name a folder`);
  return folder;
}
