export const MAX_BRANCH_BYTES = 244;

const BAD_CHARACTER = /[\u0000-\u0020\u007f~^:?*[\\]/u;

export function refProblem(name) {
  if (name === "") return "the name is empty";
  if (name === "@" || name === "HEAD") return `${name} is not a branch name`;
  if (name.startsWith("-")) return "the name starts with a dash";
  if (BAD_CHARACTER.test(name)) return "the name has a space, a control character or one of ~ ^ : ? * [ \\";
  if (name.includes("..") || name.includes("@{")) return "the name has .. or @{";
  if (/^\/|\/$|\/\//u.test(name)) return "the name has an empty part between slashes";
  if (name.endsWith(".")) return "the name ends with a dot";
  if (name.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"))) return "a part of the name starts with a dot or ends with .lock";
  return null;
}

export function capBytes(name, limit = MAX_BRANCH_BYTES) {
  if (Buffer.byteLength(name) <= limit) return name;
  return Buffer.from(name).subarray(0, limit).toString("utf8").replace(/\uFFFD+$/u, "");
}

const tidy = (text) => text.replace(/\/{2,}/gu, "/").replace(/-{2,}/gu, "-").replace(/\.{2,}/gu, ".").replace(/^[-./_]+|[-./_]+$/gu, "");

export function finishBranch(text) {
  let name = text;
  for (;;) {
    const next = tidy(capBytes(tidy(name))).replace(/\.lock$/iu, "");
    if (next === name) return name;
    name = next;
  }
}
