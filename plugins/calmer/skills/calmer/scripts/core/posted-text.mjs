import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FolderError, compileSchema, loadFolder } from "./data.mjs";
import { assertSendable } from "./secrets/index.mjs";
import { classify, findRefused, isPictographic } from "./text-classes.mjs";

const POSTED_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "posted");
const STYLE_FILE = "style.json";
const DEFAULTS = Object.freeze({ maxLength: 400, maxSentences: 1, sentenceMaxWords: 25, links: "repo", fences: 0, fenceMaxLines: 20, requiredLine: null, allowedCapitals: [], fillerOpeners: [], bareReferences: [], autolinkForms: [] });
const LINK = /\[([^\]\n]*)\]\(([^)\s]*)\)/g;
const URL_TOKEN = /\bhttps?:\/\/[^\s)\]>"'`]+/gi;
const MENTION = /(?<![\w@])@([A-Za-z0-9][A-Za-z0-9-]*(?:\/[\w.-]+)?)/g;
const CAPITALS = /(?<![A-Za-z])[A-Z]{4,}(?![A-Za-z])/g;
const SENTENCE_BREAK = /(?<=[.!?\u061F\u06D4\u0964\u0965\u1362\u17D4\u17D5\u203D\u2E2E][)"'\]]*)\s+|(?<=[\u3002\uFF01\uFF1F])|\n+/g;
const ABBREVIATIONS = new Set(["e.g.", "i.e.", "vs.", "cf.", "dr.", "mr.", "mrs.", "ms."]);
const ELLIPSIS_END = /\.{3}$/;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;

const isLetter = (char) => classify(char).startsWith("L");
const isUpperLetter = (char) => classify(char) === "Lu";
const isWordChar = (char) => char !== undefined && (char === "_" || /^[LN]/.test(classify(char)));
const startsLower = (word) => word !== "" && classify(word) === "Ll";
const stripLeadingNonLetters = (word) => [...word].filter((char, at, all) => all.slice(0, at + 1).some(isLetter)).join("");
const runOf = (chars, test) => (chars.findIndex((char) => !test(char)) === -1 ? chars.length : chars.findIndex((char) => !test(char)));

function isInitialism(word) {
  const chars = [...word];
  return chars.length >= 4 && chars.length % 2 === 0 && chars.every((char, at) => (at % 2 === 0 ? isLetter(char) : char === "."));
}

function isChain(segments) {
  return segments.slice(1, -1).some((segment, at) => segment !== "" && [...segment].every(isWordChar) && isWordChar([...segments[at]].at(-1)) && isWordChar([...segments[at + 2]][0]));
}

function isCall(segment) {
  const chars = [...segment];
  return chars.length > 0 && isUpperLetter(chars[0]) && chars[1 + runOf(chars.slice(1), isWordChar)] === "(";
}

function isAcronym(segment) {
  const chars = [...segment];
  const run = runOf(chars, isUpperLetter);
  return run >= 2 && !isWordChar(chars[run]);
}

function continuesSentence(before, after) {
  const word = stripLeadingNonLetters((/\S+$/.exec(before) ?? [""])[0]);
  if (ABBREVIATIONS.has(word.toLowerCase())) return true;
  const next = /^\S+/.exec(after)?.[0] ?? "";
  return startsLower(next) && (isInitialism(word) || ELLIPSIS_END.test(word));
}

function splitStops(text) {
  const pieces = [];
  let start = 0;
  for (const match of text.matchAll(SENTENCE_BREAK)) {
    const end = match.index + match[0].length;
    if (!match[0].includes("\n") && continuesSentence(text.slice(start, match.index), text.slice(end))) continue;
    pieces.push(text.slice(start, match.index));
    start = end;
  }
  pieces.push(text.slice(start));
  return pieces;
}

function tokenAround(chars, at) {
  let from = at;
  while (from > 0 && !/\s/.test(chars[from - 1])) from -= 1;
  let to = at + 1;
  while (to < chars.length && !/\s/.test(chars[to])) to += 1;
  return chars.slice(from, to).join("");
}

function isDottedName(token) {
  const segments = token.split(".");
  return isChain(segments) || segments.slice(1).some(isCall) || segments.slice(1).some(isAcronym);
}

function splitGlued(piece) {
  const chars = [...piece];
  const parts = [];
  let start = 0;
  for (let at = 2; at < chars.length - 1; at += 1) {
    const glued = ".!?".includes(chars[at]) && isUpperLetter(chars[at + 1]) && isLetter(chars[at - 1]) && isLetter(chars[at - 2]);
    if (!glued || isDottedName(tokenAround(chars, at))) continue;
    parts.push(chars.slice(start, at + 1).join(""));
    start = at + 1;
  }
  parts.push(chars.slice(start).join(""));
  return parts;
}

export const sentencesOf = (text) => splitStops(text).flatMap(splitGlued).map((sentence) => sentence.trim()).filter((sentence) => sentence !== "");

const compile = ({ say, pattern, flags = "" }) => ({ say, test: new RegExp(pattern, flags) });

const WORDS = { type: "array", items: { type: "string", minLength: 1 } };
const LIMIT = { type: "integer", minimum: 1 };
const TEXT = { type: "string", minLength: 1 };
const REFERENCE = { type: "object", required: ["say", "pattern"], properties: { say: TEXT, pattern: TEXT, flags: { type: "string" } }, additionalProperties: false };
const RULE_SET = {
  type: "object",
  properties: { maxLength: LIMIT, maxSentences: LIMIT, sentenceMaxWords: LIMIT, links: { enum: ["repo", "upstream"] }, fences: { type: "integer", minimum: 0 }, fenceMaxLines: LIMIT, requiredLine: { type: ["string", "null"] } },
  additionalProperties: false,
};
const STYLE_SCHEMA = compileSchema({
  type: "object",
  required: ["v", "rules"],
  properties: { v: { const: 1 }, allowedCapitals: WORDS, fillerOpeners: WORDS, rules: { type: "object", additionalProperties: RULE_SET }, bareReferences: { type: "array", items: REFERENCE }, autolinkForms: { type: "array", items: REFERENCE } },
  additionalProperties: false,
});
const TEMPLATE_FILE_SCHEMA = compileSchema({
  type: "object",
  required: ["v", "templates"],
  properties: {
    v: { const: 1 },
    templates: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["id", "rules", "text"],
        properties: { id: TEXT, rules: TEXT, text: TEXT, sample: { type: "object", additionalProperties: { type: "string" } } },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
});

const freeze = (value) => {
  if (value !== null && typeof value === "object") for (const inner of Object.values(value)) freeze(inner);
  return Object.freeze(value);
};

function checkPostedFile(value, where) {
  if (!where.endsWith(".json")) return ["a posted file is a .json file, not a line file"];
  return where === STYLE_FILE ? STYLE_SCHEMA(value) : TEMPLATE_FILE_SCHEMA(value);
}

function crossProblems(entries, style) {
  const problems = [];
  const owners = new Map();
  for (const { file, value } of entries) {
    if (file === STYLE_FILE) continue;
    value.templates.forEach((template, index) => {
      const where = `${file}: templates[${index}]`;
      if (!Object.hasOwn(style.rules, template.rules)) problems.push(`${where}.rules "${template.rules}" is not a rule set of ${STYLE_FILE}`);
      if (owners.has(template.id)) problems.push(`${where}.id "${template.id}" is already defined in ${owners.get(template.id)}`);
      else owners.set(template.id, file);
    });
  }
  return problems;
}

function readPosted(dir) {
  const { entries } = loadFolder(dir, { schema: checkPostedFile });
  const style = entries.find((entry) => entry.file === STYLE_FILE)?.value;
  if (style === undefined) throw new FolderError([`${STYLE_FILE} is missing`]);
  const problems = crossProblems(entries, style);
  if (problems.length > 0) throw new FolderError(problems);
  const templates = entries.filter((entry) => entry.file !== STYLE_FILE).flatMap(({ file, value }) => value.templates.map((template) => ({ file, ...template })));
  return freeze({ style, templates });
}

let shipped = null;

export function loadPostedData(dir = POSTED_DIR) {
  return dir === POSTED_DIR ? (shipped ??= readPosted(dir)) : readPosted(dir);
}

export const loadPostedStyle = () => loadPostedData().style;

export function postedTemplate(id) {
  const found = loadPostedData().templates.find((template) => template.id === id);
  if (found === undefined) throw new RangeError("calmer: no posted template named " + id);
  return found;
}

export function postedRules(style, name) {
  const set = style.rules?.[name];
  if (set === undefined) throw new RangeError("calmer: no posted-text rule set named " + name);
  return { ...DEFAULTS, ...set, allowedCapitals: style.allowedCapitals ?? [], fillerOpeners: style.fillerOpeners ?? [], bareReferences: (style.bareReferences ?? []).map(compile), autolinkForms: (style.autolinkForms ?? []).map(compile) };
}

export function renderPosted(template, values = {}) {
  return template.replace(/\{(\w+)\}/g, (whole, key) => {
    if (!Object.hasOwn(values, key)) throw new RangeError("calmer: the template needs a value for " + key);
    return String(values[key]);
  });
}

const closes = (line, open) => {
  const bare = line.trim();
  return bare.length >= open.marker.length && [...bare].every((char) => char === open.marker[0]);
};

function splitFences(text) {
  const prose = [];
  const blocks = [];
  let open = null;
  for (const line of text.split("\n")) {
    if (open === null) {
      const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (match === null) prose.push(line);
      else open = { marker: match[1], lines: 0 };
    } else if (closes(line, open)) {
      blocks.push(open);
      open = null;
    } else open.lines += 1;
  }
  return { prose: prose.join("\n"), blocks, unclosed: open !== null };
}

function within(url, prefix) {
  let base;
  try {
    base = new URL(prefix);
  } catch {
    return false;
  }
  const path = base.pathname.replace(/\/+$/, "");
  return url.origin === base.origin && (url.pathname === path || url.pathname.startsWith(path + "/"));
}

function urlProblem(token, rules, context) {
  let url;
  try {
    url = new URL(token);
  } catch {
    return "a link that cannot be read: " + token;
  }
  if (url.protocol !== "https:") return "a link that is not https: " + token;
  if (url.username !== "" || url.password !== "") return "a link with a name or password in it";
  const prefixes = { repo: [context.repoUrl], upstream: context.upstreamUrls ?? [] }[rules.links] ?? [];
  return prefixes.some((prefix) => typeof prefix === "string" && within(url, prefix)) ? null : "a link outside the allowed places: " + url.origin + url.pathname;
}

function openerProblem(sentence, openers) {
  const lower = sentence.toLowerCase().replace(/^[^a-z]+/, "");
  const found = openers.find((opener) => new RegExp("^" + opener.toLowerCase().replace(ESCAPE, "\\$&") + "(?![a-z])").test(lower));
  return found === undefined ? null : "it opens with the filler " + found;
}

function proseProblems(prose, rules, context) {
  const problems = [];
  const stripped = prose.replace(LINK, " ");
  const urls = [...[...prose.matchAll(LINK)].map((match) => match[2]), ...(stripped.match(URL_TOKEN) ?? [])];
  for (const url of urls) {
    const found = urlProblem(url, rules, context);
    if (found !== null) problems.push(found);
  }
  const bare = stripped.replace(URL_TOKEN, " ");
  for (const rule of [...rules.bareReferences, ...rules.autolinkForms]) if (rule.test.test(bare)) problems.push("it has " + rule.say);
  const allowed = (context.mentions ?? []).map((name) => name.toLowerCase());
  for (const match of bare.matchAll(MENTION)) if (!allowed.includes(match[1].toLowerCase())) problems.push("it mentions @" + match[1]);
  for (const word of new Set(bare.match(CAPITALS) ?? [])) if (!rules.allowedCapitals.includes(word)) problems.push("it has the shouted word " + word);
  if (bare.includes("!")) problems.push("it has an exclamation mark");
  if ([...bare].some((char) => isPictographic(char))) problems.push("it has an emoji");
  const sentences = sentencesOf(bare);
  if (sentences.length > rules.maxSentences) problems.push("it has " + sentences.length + " sentences, at most " + rules.maxSentences);
  for (const sentence of sentences) {
    if (sentence.split(/\s+/).length > rules.sentenceMaxWords) problems.push("a sentence has more than " + rules.sentenceMaxWords + " words");
    const opener = openerProblem(sentence, rules.fillerOpeners);
    if (opener !== null) problems.push(opener);
  }
  return problems;
}

function fenceProblems({ blocks, unclosed }, rules) {
  const problems = [];
  if (unclosed) problems.push("a fenced block is not closed");
  if (blocks.length > rules.fences) problems.push(rules.fences === 0 ? "a fenced block is not allowed here" : "it has " + blocks.length + " fenced blocks, at most " + rules.fences);
  if (blocks.some((block) => block.lines > rules.fenceMaxLines)) problems.push("a fenced block is longer than " + rules.fenceMaxLines + " lines");
  return problems;
}

async function secretProblem(text, context) {
  try {
    await (context.assertSendable ?? assertSendable)(text, { repo: context.repo });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export async function checkPostedText(text, rules, context = {}) {
  if (typeof text !== "string") return { ok: false, problems: ["the text is not a string"], text: "" };
  const nfc = text.replace(/\r\n/g, "\n").normalize("NFC");
  const secret = await secretProblem(nfc, context);
  if (secret !== null) return { ok: false, problems: [secret], text: nfc };
  const set = { ...DEFAULTS, ...rules };
  const problems = findRefused(nfc).filter(({ index }) => nfc[index] !== "\n").map(({ index, reason }) => "it has a character that is not allowed (U+" + nfc.codePointAt(index).toString(16).toUpperCase().padStart(4, "0") + ", " + reason + ")");
  const length = [...nfc].length;
  if (length > set.maxLength) problems.push("it has " + length + " characters, at most " + set.maxLength);
  if (set.requiredLine !== null && !nfc.split("\n").some((line) => line.trim() === set.requiredLine)) problems.push("the required line is missing: " + set.requiredLine);
  for (const copy of [nfc, nfc.normalize("NFKC")]) {
    const shape = splitFences(copy);
    problems.push(...fenceProblems(shape, set), ...proseProblems(shape.prose, set, context));
  }
  const unique = [...new Set(problems)];
  return { ok: unique.length === 0, problems: unique, text: nfc };
}
