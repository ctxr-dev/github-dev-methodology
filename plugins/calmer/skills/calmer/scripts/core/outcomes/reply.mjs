import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPostedText, loadPostedStyle, postedRules, renderPosted } from "../posted-text.mjs";
import { findRefused } from "../text-classes.mjs";

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "posted", "reply.json");

export const REPLY_KINDS = Object.freeze(["fixed", "not_changed"]);
export const LINE_MAX = 200;
export const CHARACTER_REASON = "a reply can hold letters, digits, spaces and punctuation only, and none of < > [ ] \\ ` or &#.";
export const SPACE_REASON = "a reply cannot start or end with a space.";
export const TOKEN_HELP = "{commit <hash>}, {file <path>:<line>}, {pr <number>} or {issue <number>}";

const TOKEN = /\{([a-z]+)(?: ([^{}]*))?\}/g;
const SHA = /^[0-9a-f]{7,40}$/;
const FILE = /^([\w./@+-]+):([1-9]\d{0,8})$/;
const NUMBER = /^[1-9]\d{0,8}$/;
const MARKUP = /[<>[\]\\`]/;
const ENTITY = /&[#A-Za-z0-9]+;/;
const SENTENCE_BREAK = /(?<=[.!?])\s+/;

const templateOf = (id) => JSON.parse(readFileSync(TEMPLATES, "utf8")).templates.find((template) => template.id === id).text;
const link = (label, url) => "[" + label + "](" + url + ")";

async function expand(name, argument, { head, ports }) {
  if (name === "commit") {
    if (!SHA.test(argument)) return { problem: "{commit} needs a commit hash of 7 to 40 hex digits." };
    if (!(await ports.isAncestor(argument))) return { problem: argument.slice(0, 7) + " is not a commit of this branch." };
    return { text: link(argument.slice(0, 7), await ports.refUrl({ kind: "commit", sha: argument })) };
  }
  if (name === "file") {
    const found = FILE.exec(argument);
    if (found === null || found[1].startsWith("/") || found[1].split("/").includes("..")) return { problem: "{file} needs a path inside the repository and a line, like {file src/a.mjs:12}." };
    if (!(await ports.fileExists(found[1]))) return { problem: found[1] + " is not a file at the head of this branch." };
    return { text: link(argument, await ports.refUrl({ kind: "file", sha: head, path: found[1], line: Number(found[2]) })) };
  }
  if ((name === "pr" || name === "issue") && NUMBER.test(argument)) return { text: link("#" + argument, await ports.refUrl({ kind: name === "pr" ? "pull" : "issue", number: Number(argument) })) };
  return { problem: "{" + name + "} is not a reference: use " + TOKEN_HELP + "." };
}

async function expandLine(line, context) {
  let out = "";
  let cursor = 0;
  for (const match of line.matchAll(TOKEN)) {
    const expanded = await expand(match[1], match[2] ?? "", context);
    if (expanded.problem !== undefined) return expanded;
    out += line.slice(cursor, match.index) + expanded.text;
    cursor = match.index + match[0].length;
  }
  return { text: out + line.slice(cursor) };
}

function lineProblem(line) {
  if (line === "") return "the line is empty.";
  if (line.startsWith(" ") || line.endsWith(" ")) return SPACE_REASON;
  if ([...line].length > LINE_MAX) return "the line has more than " + LINE_MAX + " characters.";
  const folded = line.normalize("NFKC");
  if ([line, folded].some((copy) => MARKUP.test(copy) || ENTITY.test(copy)) || findRefused(line, { plain: true }).length > 0) return CHARACTER_REASON;
  const bare = line.replace(TOKEN, "ref");
  if (/[{}]/.test(bare)) return "a brace is only for a reference: " + TOKEN_HELP + ".";
  if (bare.split(SENTENCE_BREAK).filter(Boolean).length > 1) return "the line must be one sentence.";
  return null;
}

export async function composeReply({ entry, thread, head, ports, assertSendable, rules = postedRules(loadPostedStyle(), "reply") }) {
  const label = "Thread " + entry.thread + ": ";
  const fail = (...reasons) => ({ ok: false, text: null, problems: reasons.map((reason) => label + reason) });
  if (!REPLY_KINDS.includes(entry.kind)) return fail("the kind must be fixed or not_changed.");
  if (typeof entry.line !== "string" || /[\r\n]/.test(entry.line)) return fail("the line must be one line of text.");
  const line = entry.line.normalize("NFC").replace(/ {2,}/g, " ");
  const refused = lineProblem(line);
  if (refused !== null) return fail(refused);
  const expanded = await expandLine(line, { head, ports });
  if (expanded.problem !== undefined) return fail(expanded.problem);
  const values = entry.kind === "fixed" ? { sha7: head.slice(0, 7), commit_url: await ports.refUrl({ kind: "commit", sha: head }), line: expanded.text } : { line: expanded.text };
  const text = renderPosted(templateOf(entry.kind === "fixed" ? "reply.fixed" : "reply.not_changed"), values);
  const context = { repoUrl: ports.repoUrl, mentions: [thread.author.login], assertSendable };
  const whole = await checkPostedText(text, rules, context);
  const alone = await checkPostedText(expanded.text, rules, context);
  const problems = [...new Set([...whole.problems, ...alone.problems])];
  return problems.length === 0 ? { ok: true, text: whole.text, problems: [] } : fail(...problems);
}
