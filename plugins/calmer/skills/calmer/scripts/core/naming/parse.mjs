import { DEFAULT_KEY_PATTERN, canonicalKey } from "../work-key.mjs";
import { NamingError } from "./errors.mjs";

const MAX_NAME_LENGTH = 300;
const MAX_PATTERN_LENGTH = 200;
const NESTED_REPEAT = /\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)[+*{]/u;

function finder(pattern) {
  if (typeof pattern !== "string" || pattern === "" || pattern.length > MAX_PATTERN_LENGTH) throw new NamingError("bad-key-pattern", `the key pattern must have 1 to ${MAX_PATTERN_LENGTH} characters`);
  if (NESTED_REPEAT.test(pattern)) throw new NamingError("bad-key-pattern", "the key pattern repeats a repeated group, which can make the search hang");
  try {
    new RegExp(pattern);
    return new RegExp(`(?<![A-Za-z0-9#])(?:${pattern})(?![A-Za-z0-9])`, "g");
  } catch (error) {
    throw new NamingError("bad-key-pattern", `the key pattern is not valid: ${error.message}`);
  }
}

export function findKey(branch, pattern = DEFAULT_KEY_PATTERN) {
  const found = [...String(branch).slice(0, MAX_NAME_LENGTH).matchAll(finder(pattern))].map((match) => canonicalKey(match[0])).filter((key) => key !== "");
  const keys = [...new Set(found)];
  if (keys.length === 0) return { state: "none", keys };
  if (keys.length > 1) return { state: "ambiguous", keys, message: `the name holds ${keys.length} keys: ${keys.join(" and ")}` };
  return { state: "one", key: keys[0], keys, hint: true, source: "branch name" };
}
