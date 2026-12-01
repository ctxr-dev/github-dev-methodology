import { readFileSync, statSync } from "node:fs";

export const TEXT_FILE_LIMIT = 64 * 1024;
const LINE_KEYS = Object.freeze(["area", "summary", "assistant", "command", "error"]);
const BLOCK_KEYS = Object.freeze(["wrong", "changed", "happened", "expected", "steps", "output"]);
const LINE_LIMIT = 200;
const BLOCK_LIMIT = 1500;
const OUTPUT_LIMIT = 4000;

export const TEXT_KEYS = Object.freeze([...LINE_KEYS, ...BLOCK_KEYS]);
export const REQUIRED_KEYS = Object.freeze({ pull: Object.freeze(["area", "summary", "wrong", "changed"]), issue: Object.freeze(["summary", "happened", "expected", "steps"]) });

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const limitOf = (key) => (LINE_KEYS.includes(key) ? LINE_LIMIT : key === "output" ? OUTPUT_LIMIT : BLOCK_LIMIT);

function valueProblem(key, value) {
  if (typeof value !== "string") return `${key} must be text`;
  if (LINE_KEYS.includes(key) && /[\r\n]/.test(value)) return `${key} must be one line`;
  return value.length > limitOf(key) ? `${key} is longer than ${limitOf(key)} characters` : null;
}

function parseJson(raw) {
  try {
    return { value: JSON.parse(raw) };
  } catch {
    return { problem: "the text file is not valid JSON" };
  }
}

function load(path, read) {
  try {
    if (statSync(path).size > TEXT_FILE_LIMIT) return { problem: `the text file is larger than ${TEXT_FILE_LIMIT} bytes` };
    return parseJson(String(read(path, "utf8")));
  } catch {
    return { problem: `the text file ${path} cannot be read` };
  }
}

export function readText(path, read = readFileSync) {
  const loaded = load(path, read);
  if (loaded.problem !== undefined) return { ok: false, text: null, problems: [`calmer: ${loaded.problem}`] };
  if (!isObject(loaded.value)) return { ok: false, text: null, problems: ["calmer: the text file must hold one JSON object"] };
  const problems = Object.keys(loaded.value).filter((key) => !TEXT_KEYS.includes(key)).map((key) => `${key} is not a key of the text file`);
  for (const key of TEXT_KEYS.filter((name) => name in loaded.value)) {
    const found = valueProblem(key, loaded.value[key]);
    if (found !== null) problems.push(found);
  }
  return problems.length === 0 ? { ok: true, text: loaded.value, problems: [] } : { ok: false, text: null, problems: problems.map((line) => `calmer: ${line}`) };
}

export const missingKeys = (text, mode) => REQUIRED_KEYS[mode].filter((key) => typeof text[key] !== "string" || text[key].trim() === "");
