import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertSendable } from "./secrets/index.mjs";
import { findRefused, isPictographic } from "./text-classes.mjs";

const STYLE_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "posted", "style.json");
const DEFAULTS = Object.freeze({ maxLength: 400, maxSentences: 1, sentenceMaxWords: 25, links: "repo", fences: 0, fenceMaxLines: 20, requiredLine: null, allowedCapitals: [], fillerOpeners: [] });
const LINK = /\[([^\]\n]*)\]\(([^)\s]*)\)/g;
const URL_TOKEN = /\bhttps?:\/\/[^\s)\]>"'`]+/gi;
const MENTION = /(?<![\w@])@([A-Za-z0-9][A-Za-z0-9-]*(?:\/[\w.-]+)?)/g;
const CAPITALS = /(?<![A-Za-z])[A-Z]{4,}(?![A-Za-z])/g;
const SENTENCE_BREAK = /(?<=[.!?])\s+|\n+/;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;

const BARE = Object.freeze([
  { say: "a bare commit hash", test: /(?<![\w/])(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40}(?![\w/])/ },
  { say: "a bare #number", test: /(?<![\w&])#\d+/ },
  { say: "a bare path and line", test: /(?<![\w/.-])[\w-]+(?:[./][\w-]+)*\.[A-Za-z][A-Za-z0-9]{0,7}:\d+/ },
]);

const AUTOLINKS = Object.freeze([
  { say: "a www. address", test: /\bwww\./i },
  { say: "an e-mail address", test: /[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/ },
  { say: "a mailto: link", test: /mailto:/i },
  { say: "a GH-number reference", test: /\bGH-\d+/i },
  { say: "an owner/repo#number reference", test: /[\w.-]+\/[\w.-]+#\d+/ },
  { say: "angle brackets", test: /[<>]/ },
]);

export const loadPostedStyle = () => JSON.parse(readFileSync(STYLE_FILE, "utf8"));

export function postedRules(style, name) {
  const set = style.rules?.[name];
  if (set === undefined) throw new RangeError("calmer: no posted-text rule set named " + name);
  return { ...DEFAULTS, ...set, allowedCapitals: style.allowedCapitals ?? [], fillerOpeners: style.fillerOpeners ?? [] };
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
  for (const rule of [...BARE, ...AUTOLINKS]) if (rule.test.test(bare)) problems.push("it has " + rule.say);
  const allowed = (context.mentions ?? []).map((name) => name.toLowerCase());
  for (const match of bare.matchAll(MENTION)) if (!allowed.includes(match[1].toLowerCase())) problems.push("it mentions @" + match[1]);
  for (const word of new Set(bare.match(CAPITALS) ?? [])) if (!rules.allowedCapitals.includes(word)) problems.push("it has the shouted word " + word);
  if (bare.includes("!")) problems.push("it has an exclamation mark");
  if ([...bare].some((char) => isPictographic(char))) problems.push("it has an emoji");
  const sentences = bare.split(SENTENCE_BREAK).map((sentence) => sentence.trim()).filter((sentence) => sentence !== "");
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
