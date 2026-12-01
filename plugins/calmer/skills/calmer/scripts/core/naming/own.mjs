import { randomInt } from "node:crypto";
import { isAbsolute, join } from "node:path";
import { canonicalKey } from "../work-key.mjs";
import { NamingError } from "./errors.mjs";
import { cutAtWordEnd, branchValue, slug } from "./tokens.mjs";

export const OWN_RULES_LINE = "Name the branch, the PR title and the description with your own rules; Calmer checks none of them.";
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const SLUG_LIMIT = 20;
const randomSuffix = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

function keyFolder(key) {
  return key === null || key === undefined ? "" : branchValue(canonicalKey(key));
}

export function ownFolder({ key = null, title = null, suffix = randomSuffix } = {}) {
  const folder = keyFolder(key);
  if (folder !== "") return folder;
  const tail = suffix();
  if (!/^[a-z0-9]{4}$/u.test(tail)) throw new NamingError("bad-suffix", "the folder suffix must be 4 lower-case letters or digits");
  const head = cutAtWordEnd(slug(title ?? ""), SLUG_LIMIT, "branch");
  return `${head === "" ? "work" : head}-${tail}`;
}

export function ownWorktree({ key = null, title = null, root, base, suffix } = {}) {
  if (typeof root !== "string" || !isAbsolute(root)) throw new NamingError("bad-root", "the worktree root must be an absolute path");
  if (typeof base !== "string" || base === "" || base.startsWith("-") || /[\u0000-\u001f\u007f]/u.test(base)) throw new NamingError("bad-base", "the base must be a name that does not start with a dash");
  const folder = ownFolder({ key, title, suffix });
  const keyed = keyFolder(key) !== "";
  const reason = keyed ? `calmer key=${canonicalKey(key)}` : "calmer";
  const path = join(root, folder);
  return {
    folder,
    path,
    reason,
    args: ["worktree", "add", "--detach", "--lock", "--reason", reason, path, base],
    contextLine: keyed ? `Work key: ${canonicalKey(key)}. ${OWN_RULES_LINE}` : OWN_RULES_LINE,
  };
}
