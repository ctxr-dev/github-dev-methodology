export const LOCK_WORD = "calmer";
export const lockReasonOf = (key) => `${LOCK_WORD} key=${key}`;
export const isOwnLock = (reason) => typeof reason === "string" && reason.startsWith(`${LOCK_WORD} key=`);
export const isCalmerLock = (reason) => typeof reason === "string" && reason.startsWith(LOCK_WORD);
export const branchLabel = (branch) => branch ?? "(detached)";

const BAD_CHARACTERS = /[\0-\x20\x7f~^:?*[\\]/;

export function checkRefName(name) {
  const text = String(name ?? "");
  if (text === "") return "a name cannot be empty";
  if (text.startsWith("-")) return `"${text}" starts with a dash, so git could read it as an option`;
  if (BAD_CHARACTERS.test(text)) return `"${text}" holds a character that a branch name cannot have`;
  if (text.includes("..") || text.includes("@{") || text.includes("//")) return `"${text}" is not a valid branch name`;
  if (text.startsWith("/") || text.endsWith("/") || text.endsWith(".") || text.endsWith(".lock") || text === "@") return `"${text}" is not a valid branch name`;
  if (text.split("/").some((part) => part.startsWith("."))) return `"${text}" has a part that starts with a dot`;
  return null;
}

export function folderOf(name) {
  const folder = String(name).replaceAll("/", "-");
  if (folder === "" || folder === "." || folder === "..") throw new Error(`calmer: "${name}" cannot name a folder`);
  return folder;
}
