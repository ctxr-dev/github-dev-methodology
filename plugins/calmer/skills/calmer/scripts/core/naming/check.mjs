import { DEFAULT_KEY_PATTERN } from "../work-key.mjs";
import { NamingError } from "./errors.mjs";
import { optionOf, templateOf } from "./modes.mjs";
import { findKey } from "./parse.mjs";
import { MAX_BRANCH_BYTES } from "./refname.mjs";
import { render } from "./render.mjs";
import { parseTemplate, tokensIn } from "./template.mjs";

export const SAMPLE = Object.freeze({ key: "ABC-123", type: "feat", scope: "auth", title: "Handle empty password at login", repo: "shop", user: "dana" });
const LONG_WORDS = ["handle", "\u00fcberpr\u00fcfung", "empty", "\u00f1and\u00fa", "password", "\u65e5\u672c\u8a9e", "login", "caf\u00e9"];
export const LONG_TITLE = Array.from({ length: 80 }, (_, at) => LONG_WORDS[at % LONG_WORDS.length]).join(" ");
const omit = (values, name) => Object.fromEntries(Object.entries(values).filter(([field]) => field !== name));
export const PREVIEWS = Object.freeze([
  Object.freeze({ label: "all values", values: SAMPLE }),
  Object.freeze({ label: "no key", values: omit(SAMPLE, "key") }),
  Object.freeze({ label: "no type", values: omit(SAMPLE, "type") }),
  Object.freeze({ label: "very long title", values: Object.freeze({ ...SAMPLE, title: LONG_TITLE }) }),
]);
export const TITLE_LIMIT = 256;
const CONVENTIONAL_TITLE = /^[a-z]+(?:\([^)]*\))?!?: \S/u;
const CONVENTIONAL_BRANCH_PREFIX = /^(?:feature|bugfix|hotfix|release|chore)\//u;
const SAFE_BRANCH_CHARACTER = /[A-Za-z0-9._/-]/u;

export function gitRefCheck(run) {
  return (name) => {
    if (name.startsWith("-")) return { ok: false, reason: "the name starts with a dash" };
    const result = run("git", ["check-ref-format", "--branch", name]);
    if (result.error) return { ok: false, reason: String(result.error.message) };
    return result.status === 0 ? { ok: true, reason: null } : { ok: false, reason: (result.stderr ?? "").trim() || "git refuses the name" };
  };
}

function branchFindings(text, refCheck, keyPattern) {
  const problems = [];
  const bytes = Buffer.byteLength(text);
  if (bytes > MAX_BRANCH_BYTES) problems.push(`the name has ${bytes} bytes, over the limit of ${MAX_BRANCH_BYTES}`);
  const verdict = refCheck(text);
  if (!verdict.ok) problems.push(`git does not accept the name: ${verdict.reason}`);
  const parsed = findKey(text, keyPattern);
  if (parsed.state === "ambiguous") problems.push(parsed.message);
  return { problems, parsed };
}

function previewOf(kind, template, { label, values }, { refCheck, keyPattern }) {
  try {
    const text = render(kind, template, values);
    return { label, text, problems: [], ...(kind === "branch" ? branchFindings(text, refCheck, keyPattern) : {}) };
  } catch (error) {
    if (!(error instanceof NamingError)) throw error;
    return error.code === "missing-value" ? { label, text: null, asks: error.message, problems: [] } : { label, text: null, problems: [error.message] };
  }
}

function lowerKeyHidesKey(tokens, keyPattern) {
  const lowered = tokens.some((token) => token.name === "key" && token.transform?.kind === "lower");
  return lowered && findKey("ABC-123", keyPattern).keys.includes("ABC-123") && !findKey("abc-123", keyPattern).keys.includes("ABC-123");
}

function warningsFor({ kind, template, nodes, previews, mergeStyle, keyPattern, keyRequired, conventionalBranch }) {
  const warnings = [];
  const tokens = tokensIn(nodes);
  const texts = previews.filter((preview) => preview.text !== null).map((preview) => preview.text);
  if (kind === "branch") {
    const odd = [...new Set(Array.from(texts.join("")).filter((char) => !SAFE_BRANCH_CHARACTER.test(char)))];
    if (odd.length > 0) warnings.push(`the name has ${odd.map((char) => JSON.stringify(char)).join(" ")}, which is not safe in a shell or a web address`);
    if ((conventionalBranch || CONVENTIONAL_BRANCH_PREFIX.test(template)) && texts.some((text) => text.includes("_"))) warnings.push("the name has an underscore, but Conventional Branch allows only letters, digits, dots and dashes");
    if (lowerKeyHidesKey(tokens, keyPattern)) warnings.push("the key is written in lower case, but the key pattern finds only upper-case keys like ABC-123");
    if (keyRequired && !tokens.some((token) => token.name === "key")) warnings.push("the pattern has no <key>, but this project needs a task key in the name");
  }
  if (kind === "title") {
    const all = previews[0]?.text ?? null;
    if ((mergeStyle === "squash" || mergeStyle === "rebase") && all !== null && !CONVENTIONAL_TITLE.test(all)) warnings.push(`the title has no type: part, but with ${mergeStyle} merges it becomes the commit message`);
    const long = previews.find((preview) => preview.label === "very long title")?.text ?? null;
    if (long !== null && Array.from(long).length > TITLE_LIMIT) warnings.push(`a long title makes the PR title longer than ${TITLE_LIMIT} characters; cut it with <title:max200>`);
  }
  return warnings;
}

export function checkNaming({ kind, stored, mergeStyle = null, keyPattern = DEFAULT_KEY_PATTERN, keyRequired = false, conventionalBranch = false, refCheck }) {
  const template = templateOf(kind, stored);
  const option = optionOf(kind, stored);
  const result = { kind, option, template, previews: [], warnings: [], problems: [] };
  if (template === null) return result;
  if (kind === "branch" && typeof refCheck !== "function") throw new TypeError("a branch check needs refCheck");
  let nodes;
  try {
    nodes = parseTemplate(template, kind);
    if (kind === "branch") findKey("x", keyPattern);
  } catch (error) {
    if (!(error instanceof NamingError)) throw error;
    return { ...result, problems: [error.message] };
  }
  const previews = PREVIEWS.map((preview) => previewOf(kind, template, preview, { refCheck, keyPattern }));
  const problems = previews.flatMap((preview) => preview.problems.map((problem) => `${preview.label}: ${problem}`));
  const warnings = option === "custom" ? warningsFor({ kind, template, nodes, previews, mergeStyle, keyPattern, keyRequired, conventionalBranch }) : [];
  return { ...result, previews, warnings, problems };
}

export function previewLines(result) {
  return result.previews.map((preview) => {
    if (preview.text === null) return `${preview.label}: ${preview.asks === undefined ? preview.problems.join("; ") : `${preview.asks} (Calmer will ask)`}`;
    const found = preview.parsed?.state === "one" ? ` (key ${preview.parsed.key})` : preview.parsed?.state === "none" ? " (no key)" : "";
    return `${preview.label}: ${preview.text}${found}`;
  });
}
