import { guard } from "../authority/guard-store.mjs";
import { matchSendForm, unlocatedVerb } from "../authority/send-forms.mjs";
import { CLOSING_VERBS, SPECS } from "./carrier-forms.mjs";
import { wgetFileOption } from "./option-names.mjs";

const PATH_FLAGS = { curl: ["-T", "--upload-file", "-K", "--config"] };
const URL_QUERY_FLAGS = ["--url-query", "--expand-url-query"];
const VARIABLE_FILE = /^[A-Za-z0-9_]+(?:\[[0-9]*-?[0-9]*\])?@(.*)$/s;
const LONG_OPTION = /^--([^=]+)(?:=(.*))?$/s;
const URL_WORD = /^[a-z][a-z0-9+.-]*:\/\//i;
const SOCAT_FILE = /^(?:file|open|gopen):([^,]*)/i;
const AWS_FILE = /^fileb?:\/\/(.*)$/s;
const HTTPIE_DATA_FILE = /^[^=@:]+(?::=|==|=)@(.+)$/s;
const HTTPIE_FORM_FILE = /^[^=@:]+@(.+)$/s;
const MAIL_ATTACH = ["-A", "-a", "--attach", "--attachment"];
export const LENIENT = new Set(["rclone", "gsutil", "aws", "socat", "mail", "mailx", "s-nail", "mutt", "http", "https", "xh"]);
const FORM_FLAGS = ["-F", "--form"];
const REMOTE_OPERAND = /^(?:[a-z][a-z0-9+.-]*:\/\/|(?:[^\s/@:]+@)?[^\s/:]+:)/i;
const GH_BASE = { text: ["--body", "-b", "--notes", "-n", "--title", "-t", "--desc", "--message"], file: ["--body-file", "-F", "--notes-file", "--add"], value: [] };
const GH_MORE = {
  gist: { text: ["-d"], file: ["-a"], value: ["-f", "--filename", "-r", "--remove"] },
  pr: { text: ["--subject"], file: [], value: [] },
  release: { text: [], file: [], value: ["--target", "-R", "--repo", "--discussion-category", "--notes-start-tag", "--tag"] },
};
const unquote = (name) => name.replace(/^"(.*)"$/, "$1");
export const GH_SENDS = { pr: ["create", "comment", "edit", "review", "close", "reopen", "merge"], issue: ["create", "comment", "edit", "close", "reopen"], release: ["create", "edit", "upload"], gist: ["create", "edit"] };
const GH_VERB_ALIASES = new Map([["new", "create"]]);

export const ghVerb = (verb) => GH_VERB_ALIASES.get(verb) ?? verb;

export function ghFlagKinds(sub, verb) {
  const more = GH_MORE[sub] ?? { text: [], file: [], value: [] };
  const closing = CLOSING_VERBS.has(verb) ? ["-c", "--comment"] : [];
  return { text: new Set([...GH_BASE.text, ...more.text, ...closing]), file: new Set([...GH_BASE.file, ...more.file]), value: new Set(more.value) };
}

function withoutLabel(path) {
  const at = path.indexOf("#");
  return at > 0 ? path.slice(0, at) : path;
}

export function ghFileOperands(sub, verb, operands) {
  if (sub === "gist") return verb === "create" ? operands : operands.slice(1);
  if (sub === "release" && verb !== "edit") return operands.slice(1).map(withoutLabel);
  return [];
}

function formFiles(field) {
  const equals = field.indexOf("=");
  const content = field.slice(equals + 1);
  if (equals < 0 || !/^[@<]/.test(content)) return [];
  const names = content.slice(1).split(";")[0];
  return (content[0] === "@" ? names.split(",") : [names]).map(unquote);
}

function encodedFile(field) {
  const at = field.indexOf("@");
  return field.includes("=") || at < 0 ? [] : [field.slice(at + 1)];
}

function variableFile(field) {
  const found = VARIABLE_FILE.exec(field);
  return found === null ? [] : [found[1]];
}

function wgetFiles(words) {
  const paths = [];
  for (let at = 1; at < words.length && words[at] !== "--"; at += 1) {
    const found = LONG_OPTION.exec(words[at]);
    if (found === null || wgetFileOption(found[1]) === null) continue;
    const value = found[2] ?? words[(at += 1)];
    if (value !== undefined) paths.push(value);
  }
  return paths;
}

function operandsOf(words, spec) {
  const found = [];
  for (let at = 1; at < words.length; at += 1) {
    const word = words[at];
    if (word === "--") return [...found, ...words.slice(at + 1)];
    const short = /^-[^-]$/.test(word);
    if (short ? spec.carry.includes(word[1]) : spec.longs.includes(word)) at += 1;
    else if (!word.startsWith("-")) found.push(word);
  }
  return found;
}

function uploadedSources(words) {
  const operands = operandsOf(words, SPECS[words[0]]);
  if (operands.length < 2 || !REMOTE_OPERAND.test(operands.at(-1))) return [];
  return operands.slice(0, -1).filter((operand) => !REMOTE_OPERAND.test(operand));
}

const operandWords = (words) => words.slice(1).filter((word) => !word.startsWith("-") && !REMOTE_OPERAND.test(word));
const socatFiles = (words) => words.flatMap((word) => SOCAT_FILE.exec(word)?.slice(1) ?? []);

function awsFiles(words) {
  const paths = [];
  words.forEach((word, at) => {
    const value = word.startsWith("--") && word.includes("=") ? word.slice(word.indexOf("=") + 1) : word;
    const uri = AWS_FILE.exec(value);
    if (uri !== null) paths.push(uri[1]);
    else if (word === "--body" && words[at + 1] !== undefined) paths.push(words[at + 1]);
    else if (word.startsWith("--body=")) paths.push(word.slice(7));
  });
  return paths;
}

function mailFiles(words) {
  const paths = [];
  words.forEach((word, at) => {
    if (MAIL_ATTACH.includes(word) && words[at + 1] !== undefined) paths.push(words[at + 1]);
    else if (/^--attach(?:ment)?=/.test(word)) paths.push(word.slice(word.indexOf("=") + 1));
  });
  return paths;
}

function httpieFiles(words) {
  const form = words.some((word) => ["-f", "--form", "--multipart"].includes(word));
  return words.slice(1).flatMap((word) => {
    if (word.startsWith("-") || URL_WORD.test(word)) return [];
    return (HTTPIE_DATA_FILE.exec(word) ?? (form ? HTTPIE_FORM_FILE.exec(word) : null))?.slice(1) ?? [];
  });
}

const READERS = new Map([["aws", awsFiles], ["socat", socatFiles], ["mail", mailFiles], ["mailx", mailFiles], ["s-nail", mailFiles], ["mutt", mailFiles], ["http", httpieFiles], ["https", httpieFiles], ["xh", httpieFiles]]);

export function transferFiles(words, forced = false) {
  const command = words[0];
  if (command === "scp" || command === "rsync") return uploadedSources(words);
  if (command === "wget") return wgetFiles(words);
  const reader = READERS.get(command);
  if (reader !== undefined) return reader(words);
  if (leniently(words, forced)) return operandWords(words);
  const paths = [];
  words.forEach((word, at) => {
    const value = words[at + 1];
    if (value === undefined) return;
    if (PATH_FLAGS[command]?.includes(word)) paths.push(value);
    else if (command === "curl" && FORM_FLAGS.includes(word)) paths.push(...formFiles(value));
    else if (command === "curl" && word === "--data-urlencode") paths.push(...encodedFile(value));
    else if (command === "curl" && URL_QUERY_FLAGS.includes(word)) paths.push(...encodedFile(value));
    else if (command === "curl" && word === "--variable") paths.push(...variableFile(value));
  });
  return paths;
}

const BARE_FLAGS = new Set(["-h", "--help", "--version"]);
const NOT_PUSHING = /^(?:0|f|false)$/i;

export const programName = (word) => word.replace(/^=(?![=(])/, "").replace(/^.*[/\\]/, "").toLowerCase();

const isFlag = (word) => word.length > 1 && word.startsWith("-");
const takesNext = (word) => !BARE_FLAGS.has(word) && !word.includes("=") && (word.startsWith("--") || word.length === 2);

export function ghRoute(given) {
  const named = [];
  for (let at = 1; at < given.length && named.length < 2 && given[at] !== "--"; at += 1) {
    if (isFlag(given[at])) at += takesNext(given[at]) ? 1 : 0;
    else named.push(at);
    if (given[named[0]] === "api") break;
  }
  const [sub, verb] = named.map((at) => given[at]);
  if (sub === undefined || (verb === undefined && sub !== "api")) return { sub, verb, words: given };
  const rest = given.filter((word, at) => at > 0 && !named.includes(at));
  return { sub, verb, words: [given[0], ...named.map((at) => given[at]), ...rest] };
}

export const pushesRepo = (words) => words.some((word) => word === "--push" || (word.startsWith("--push=") && !NOT_PUSHING.test(word.slice(7))));

export const NETWORK_REDIRECT = /^\/dev\/(?:tcp|udp)\//;

const SEND_TOOLS = new Set(["curl", "wget", "ssh", "scp", "rsync", "nc", "ncat"]);

export function readsAsSend(words) {
  const forms = guard().sendForms.forms;
  const matched = matchSendForm(words, forms);
  if (matched !== null) return forms.find((form) => form.id === matched.id).unread !== true;
  return SEND_TOOLS.has(words[0]) || unlocatedVerb(words, forms);
}

export const leniently = (words, forced) => LENIENT.has(words[0]) || (forced && !readsAsSend(words));
