import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, sep } from "node:path";
import { recordBlock } from "./allow.mjs";
import { SPECS, decodeCarrier, separateAttached, transferFiles } from "./carrier-forms.mjs";
import { genericToken } from "./mask.mjs";
import { checkoutRoots } from "./pushrange.mjs";
import { fill } from "./status.mjs";

export const SEND_CAP_BYTES = 1024 * 1024;
export const DEADLINE_MS = 40000;
export const INPUT_LIMIT_BYTES = 24 * 1024 * 1024;
const CONTEXTUAL_TIER = 2;
const SEND_TOOLS = new Set(["curl", "wget", "ssh", "scp", "rsync", "nc", "ncat"]);
const PUBLISH = [["npm", "publish"], ["pnpm", "publish"], ["yarn", "publish"], ["cargo", "publish"], ["twine", "upload"], ["docker", "push"], ["gem", "push"]];
const GH_SENDS = { pr: ["create", "comment", "edit", "review"], issue: ["create", "comment", "edit"], release: ["create", "edit", "upload"], gist: ["create", "edit"] };
const TEXT_FLAGS = new Set(["--body", "-b", "--notes", "-n", "--title", "-t", "--desc", "--message"]);
const FILE_FLAGS = new Set(["--body-file", "-F", "--notes-file"]);
const FIELD_FLAGS = new Set(["-f", "-F", "--field", "--raw-field"]);
const DECIDING = new Set(["query", "event", "enforcement"]);
const HIDDEN_PUSH = /^(?:-c|--git-dir|--work-tree|--namespace|--repo|--receive-pack|--exec)(?:=|$)|^GIT_[A-Z0-9_]+=/;
const CONTENTS_FIELD = /\bcontents"?\s*:\s*"([A-Za-z0-9+/=]{4,})"/g;

const decodedContents = (text) => [...text.matchAll(CONTENTS_FIELD)].map((match) => Buffer.from(match[1], "base64").toString("utf8"));
const SIGNATURES = [[0x1f, 0x8b], [0x50, 0x4b, 3, 4], [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0], [0x28, 0xb5, 0x2f, 0xfd], [0x42, 0x5a, 0x68], [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]];
const TARGETS = { "gh pr comment": "GitHub pull request comment", "gh issue comment": "GitHub issue comment", "git commit": "git commit message", "git tag": "git tag message" };
const UNSET = Symbol("unset");

export function splitCommand(command) {
  const segments = [];
  let words = [];
  let word = null;
  let quote = null;
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endSegment = () => {
    endWord();
    if (words.length > 0) segments.push(words);
    words = [];
  };
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];
    if (quote !== null) {
      if (char === quote) quote = null;
      else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= "";
    } else if (char === "\\" && index + 1 < command.length) {
      word = (word ?? "") + command[(index += 1)];
    } else if (/\s/.test(char) && char !== "\n") endWord();
    else if (char === "\n" || char === ";" || char === "&" || char === "|") endSegment();
    else if (char === "<") {
      endWord();
      words.push("<");
    } else word = (word ?? "") + char;
  }
  endSegment();
  return segments;
}

function expand(text, env) {
  if (/\$\(|`/.test(text)) return { text, unresolved: "a command substitution" };
  let unresolved = null;
  const done = text.replaceAll(/\$(?:\{(\w+)\}|(\w+))/g, (whole, braced, plain) => {
    const value = env[braced ?? plain];
    if (value === undefined) unresolved = `the variable ${braced ?? plain}`;
    return value ?? whole;
  });
  return { text: done, unresolved };
}

function flagValue(words, index) {
  const word = words[index];
  const equals = word.indexOf("=");
  if (word.startsWith("--") && equals > 0) return { name: word.slice(0, equals), value: word.slice(equals + 1), used: 0 };
  return { name: word, value: words[index + 1], used: 1 };
}

function insideCarrierRoots(real, ctx) {
  const previews = ctx.block?.home === undefined ? [] : [join(ctx.block.home, "previews")];
  const roots = [...checkoutRoots(ctx), ...previews].map((root) => {
    try {
      return ctx.real(root);
    } catch {
      return root;
    }
  });
  return roots.some((root) => real === root || real.startsWith(root.endsWith(sep) ? root : root + sep));
}

function readCarrier(path, ctx, confined) {
  const full = isAbsolute(path) ? path : join(ctx.cwd, path);
  if (/[*?[]/.test(path) || path === "-") return { unresolved: `the operand ${path === "-" ? "standard input" : "a glob"}` };
  let stat;
  try {
    stat = ctx.stat(full);
  } catch {
    return { unresolved: "a file that cannot be read" };
  }
  if (!stat.isFile()) return { unresolved: "a file that is not a regular file" };
  if (confined) {
    let real;
    try {
      real = ctx.real(full);
    } catch {
      return { unresolved: "a file that cannot be read" };
    }
    if (!insideCarrierRoots(real, ctx)) return { outside: true };
  }
  if (stat.size > SEND_CAP_BYTES) return { tooLarge: true };
  let bytes;
  try {
    bytes = ctx.read(full);
  } catch {
    return { unresolved: "a file that cannot be read" };
  }
  if (SIGNATURES.some((signature) => signature.every((byte, at) => bytes[at] === byte))) return { unresolved: "a compressed file" };
  return decodeCarrier(bytes);
}

const empty = () => ({ pieces: [], unresolved: [], tooLarge: false, push: false, deny: null, deciding: false });

function addFile(out, path, ctx, deciding = false, confined = true) {
  const found = readCarrier(path, ctx, confined);
  if (found.text !== undefined) out.pieces.push(found.text);
  else if (found.tooLarge) out.tooLarge = true;
  else if (found.outside) out.deny ??= ctx.texts.carrierOutside;
  else {
    out.unresolved.push(found.unresolved);
    out.deciding ||= deciding;
  }
}

function addValue(out, value, ctx, deciding = false) {
  const given = expand(String(value ?? ""), ctx.env);
  if (given.unresolved !== null) {
    out.unresolved.push(given.unresolved);
    out.deciding ||= deciding;
  }
  if (given.text.startsWith("@")) addFile(out, given.text.slice(1), ctx, deciding);
  else out.pieces.push(given.text);
}

function extractGh(given, ctx, out) {
  const [, sub, verb] = given;
  const words = separateAttached(given, sub === "api" ? 2 : 3, sub === "api" ? SPECS.ghApi : SPECS.gh);
  if (sub === "api") {
    for (let at = 2; at < words.length; at += 1) {
      const { name, value, used } = flagValue(words, at);
      if (name === "--input") addFile(out, expand(value ?? "-", ctx.env).text, ctx, true);
      else if (FIELD_FLAGS.has(name)) {
        const field = String(value ?? "");
        const key = field.slice(0, field.indexOf("="));
        addValue(out, field.slice(field.indexOf("=") + 1), ctx, DECIDING.has(key));
        if (key === "content") out.pieces.push(Buffer.from(field.slice(field.indexOf("=") + 1), "base64").toString("utf8"));
        out.pieces.push(...decodedContents(field));
      } else continue;
      at += used;
    }
    return;
  }
  if (!GH_SENDS[sub]?.includes(verb)) return;
  const operands = [];
  for (let at = 3; at < words.length; at += 1) {
    const { name, value, used } = flagValue(words, at);
    if (TEXT_FLAGS.has(name)) addValue(out, value, ctx);
    else if (FILE_FLAGS.has(name)) addFile(out, expand(value ?? "-", ctx.env).text, ctx);
    else if (name === "--add") addFile(out, expand(value ?? "", ctx.env).text, ctx);
    else {
      if (!name.startsWith("-")) operands.push(name);
      continue;
    }
    at += used;
  }
  const fileOperands = sub === "gist" && verb === "create" ? operands : sub === "release" && ["create", "upload"].includes(verb) ? operands.slice(1) : [];
  for (const path of fileOperands) addFile(out, expand(path, ctx.env).text, ctx);
}

function gitVerb(words) {
  for (let at = 1; at < words.length; at += 1) {
    if (["-c", "-C"].includes(words[at])) at += 1;
    else if (!words[at].startsWith("-")) return { verb: words[at], at };
  }
  return { verb: null, at: words.length };
}

function extractGit(words, ctx, out) {
  const { verb, at } = gitVerb(words);
  if (verb === "push" || (verb === "subtree" && words[at + 1] === "push") || verb === "send-pack") {
    if (words.some((word) => HIDDEN_PUSH.test(word))) out.deny = ctx.texts.hiddenPush;
    out.push = true;
    return;
  }
  if (verb !== "commit" && verb !== "tag") return;
  const given = separateAttached(words, at + 1, SPECS.git);
  for (let index = at + 1; index < given.length; index += 1) {
    const word = given[index];
    if (/^-[a-zA-Z]*m$/.test(word) || word === "--message") addValue(out, given[(index += 1)], ctx);
    else if (word === "-F" || word === "--file") addFile(out, expand(given[(index += 1)] ?? "-", ctx.env).text, ctx, false, false);
  }
}

function extractWords(given, ctx, out) {
  const words = separateAttached(given, 1, SPECS[given[0]]);
  for (let at = 0; at < words.length; at += 1) {
    if (words[at] === "<") {
      out.unresolved.push("a redirect from standard input");
      at += 1;
    } else addValue(out, words[at], ctx);
  }
  for (const path of transferFiles(words)) addFile(out, expand(path, ctx.env).text, ctx);
}

function extract(words, ctx) {
  const out = empty();
  const start = words.findIndex((word) => !/^[A-Za-z_]\w*=/.test(word));
  const rest = start < 0 ? [] : words.slice(start);
  const prefixed = start < 0 ? words : words.slice(0, start);
  const command = rest[0] ?? "";
  if (command === "gh") extractGh(rest, ctx, out);
  else if (command === "git") {
    extractGit(rest, ctx, out);
    if (out.push && prefixed.some((word) => HIDDEN_PUSH.test(word))) out.deny = ctx.texts.hiddenPush;
  } else if (SEND_TOOLS.has(command) || PUBLISH.some(([tool, verb]) => command === tool && rest[1] === verb)) extractWords(rest, ctx, out);
  return { ...out, command, words: rest };
}

function strings(value, found = []) {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) value.forEach((item) => strings(item, found));
  else if (value !== null && typeof value === "object") Object.entries(value).forEach(([key, item]) => (found.push(key), strings(item, found)));
  return found;
}

const targetOf = (words) => TARGETS[words.slice(0, 3).join(" ")] ?? TARGETS[words.slice(0, 2).join(" ")] ?? "outgoing text";

async function answer(kind, reason, ctx, hit = null) {
  const codex = ctx.client === "codex";
  const decision = kind === "ask" ? (codex || (ctx.client === "omp" && !ctx.hasUi) ? "deny" : "ask") : "deny";
  let text = reason;
  if (kind === "ask" && codex) {
    const { id } = hit === null ? { id: null } : await recordBlock({ ...ctx.block, hit });
    text = `${reason} ${id === null ? ctx.texts.blockNotSaved : fill(ctx.texts.codex, { id })}`;
  }
  return { decision, reason: text, send: true };
}

async function judgeText(text, ctx, label, words) {
  const { hits, complete } = await ctx.masker.scan(text, { profile: "block" });
  if (!complete) return { kind: "deny", reason: ctx.texts.tooLargeReason };
  const first = hits[0];
  if (first === undefined) return null;
  const contextual = hits.every((hit) => hit.tier === CONTEXTUAL_TIER);
  const reason = contextual
    ? fill(ctx.texts.ask, { name: first.label, length: first.length, line: first.line })
    : fill(ctx.texts.deny, { target: label, label: first.label, length: first.length, line: first.line, masked: genericToken(first.length) });
  const toGithub = ["curl", "wget"].includes(words[0]) && words.some((word) => /(?:^|\/\/|\.)github\.com/.test(word));
  const hit = { rule: first.rule, repo: ctx.block?.repo ?? "-", file: "(a send, not a push)", value: text.slice(first.start, first.end), preview: genericToken(first.length) };
  return { kind: contextual ? "ask" : "deny", reason: toGithub ? `${reason} Use \`gh api\` to make this call.` : reason, hit };
}

export async function decideOutbound({ client, hasUi = false, call, env = {}, cwd = process.cwd(), masker, texts, block = null, pushCheck = null, extraCheck = null, startedAt = Date.now(), now = Date.now, deadlineMs = DEADLINE_MS, read = readFileSync, stat = statSync, real = realpathSync }) {
  const ctx = { client, hasUi, env, cwd, masker, texts, block, read, stat, real };
  const quiet = { decision: "allow", reason: null, send: false };
  const sends = call.kind === "mcp" ? [{ pieces: strings(call.input), unresolved: [], tooLarge: false, push: false, deny: null, command: "mcp", words: ["mcp"] }] : splitCommand(call.command).map((words) => extract(words, ctx));
  const relevant = sends.filter((send) => send.pieces.length > 0 || send.unresolved.length > 0 || send.push || send.deny !== null || send.tooLarge);
  if (relevant.length === 0) return quiet;
  const mode = (await masker.status()).mode;
  const commitLike = relevant.every((send) => send.words[0] === "git" && !send.push);
  let unresolved = null;
  for (const send of relevant) {
    if (send.deny !== null) return answer("deny", send.deny, ctx);
    if (send.tooLarge) return answer("deny", texts.tooLargeReason, ctx);
    if (send.deciding) return answer("deny", texts.decidingField, ctx);
    if (mode !== "full" && !commitLike) return answer("deny", texts.cannotCheck, ctx);
    for (const piece of send.pieces) {
      if (now() - startedAt > deadlineMs) return answer("deny", texts.tooLargeReason, ctx);
      const found = await judgeText(piece, ctx, targetOf(send.words), send.words);
      if (found?.kind === "deny") return answer("deny", found.reason, ctx);
      if (found?.kind === "ask") unresolved ??= found;
      if (extraCheck !== null) {
        const extra = await extraCheck({ text: piece, words: send.words, env, call });
        if (extra?.denied === true) return answer("deny", extra.reason, ctx);
      }
    }
    if (send.unresolved.length > 0) unresolved ??= { reason: fill(texts.unresolvedCarrier, { source: send.unresolved[0] }), hit: null };
    if (send.push && pushCheck !== null) {
      const pushed = await pushCheck(send.words);
      if (pushed?.decision === "deny") return answer("deny", pushed.reason, ctx);
    }
  }
  return unresolved === null ? { decision: "allow", reason: null, send: true } : answer("ask", unresolved.reason, ctx, unresolved.hit ?? null);
}
