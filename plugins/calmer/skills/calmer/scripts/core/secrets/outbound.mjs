import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, sep } from "node:path";
import { isReadOnlyGh, sweepGhWords } from "./gh-sweep.mjs";
import { recordBlock } from "./allow.mjs";
import { SPECS, decodeCarrier, decodedFields, fieldParts, ghSpec, separateAttached } from "./carrier-forms.mjs";
import { GH_SENDS, NETWORK_REDIRECT, ghFileOperands, ghFlagKinds, ghRoute, ghVerb, leniently, programName, pushesRepo, readsAsSend } from "./transfer-carriers.mjs";
import { carrierPaths } from "./brace-tilde.mjs";
import { genericToken } from "./mask.mjs";
import { checkoutRoots, gitVerb, messageOperands } from "./pushrange.mjs";
import { fill } from "./status.mjs";
import { guard } from "../authority/guard-store.mjs";
import { matchSendForm } from "../authority/send-forms.mjs";
import { unwrap } from "../authority/unwrap.mjs";

export const SEND_CAP_BYTES = 1024 * 1024;
export const DEADLINE_MS = 40000;
export const INPUT_LIMIT_BYTES = 24 * 1024 * 1024;
const CONTEXTUAL_TIER = 2;
const FIELD_FLAGS = new Set(["-f", "-F", "--field", "--raw-field"]);
const DECIDING = new Set(["query", "event", "enforcement"]);
const HIDDEN_PUSH = /^(?:-c|--git-dir|--work-tree|--namespace|--repo|--receive-pack|--exec)(?:=|$)|^GIT_[A-Z0-9_]+=/;

const SIGNATURES = [[0x1f, 0x8b], [0x50, 0x4b, 3, 4], [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0], [0x28, 0xb5, 0x2f, 0xfd], [0x42, 0x5a, 0x68], [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]];
const TARGETS = { "gh pr comment": "GitHub pull request comment", "gh issue comment": "GitHub issue comment", "git commit": "git commit message", "git tag": "git tag message" };
const UNSET = Symbol("unset");

const INPUT_REDIRECT = /^</;
const UNREAD_SEND = "the arguments of a send that the secret check does not read";

function segmentWords(segment) {
  const assignments = segment.vars.map((variable) => `${variable.name}${variable.append ? "+=" : "="}${variable.value}`);
  const inputs = segment.redirects.filter((redirect) => INPUT_REDIRECT.test(redirect.op)).flatMap((redirect) => ["<", redirect.target?.raw ?? ""]);
  return [...assignments, ...segment.words.map((word) => word.value), ...inputs];
}

const sendsForm = (segment) => segment.program !== null && segment.program.name !== "git" && matchSendForm([programName(segment.program.name), ...segment.words.slice(1).map((word) => word.value)], guard().sendForms.forms) !== null;

const hasNetworkRedirect = (segment) => segment.redirects.some((redirect) => NETWORK_REDIRECT.test(redirect.target?.value ?? ""));

export function readCall(command, ports = {}) {
  let units;
  try {
    ({ units } = unwrap(command, ports));
  } catch {
    return [{ send: true, segments: [] }];
  }
  const calls = units.filter((unit) => unit.call);
  const network = calls.some((unit) => unit.call.segments.some(hasNetworkRedirect));
  return calls.map((unit) => ({ send: unit.call.segments.some(sendsForm), network, segments: unit.call.segments.map(segmentWords).filter((words) => words.length > 0) }));
}

export const splitCommand = (command, ports) => readCall(command, ports).flatMap((unit) => unit.segments);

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

function readCarrier(path, ctx, confined, lenient = false) {
  const full = isAbsolute(path) ? path : join(ctx.cwd, path);
  if (/[*?[]/.test(path) || path === "-") return { unresolved: `the operand ${path === "-" ? "standard input" : "a glob"}` };
  let stat;
  try {
    stat = ctx.stat(full);
  } catch {
    return lenient ? { text: "" } : { unresolved: "a file that cannot be read" };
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

function addFile(out, path, ctx, deciding = false, confined = true, lenient = false) {
  const found = readCarrier(path, ctx, confined, lenient);
  if (found.text !== undefined) out.pieces.push(found.text);
  else if (found.tooLarge) out.tooLarge = true;
  else if (found.outside) out.deny ??= ctx.texts.carrierOutside;
  else {
    out.unresolved.push(found.unresolved);
    out.deciding ||= deciding;
  }
  return found.text;
}

function addValue(out, value, ctx, deciding = false) {
  const given = expand(String(value ?? ""), ctx.env);
  if (given.unresolved !== null) {
    out.unresolved.push(given.unresolved);
    out.deciding ||= deciding;
  }
  if (given.text.startsWith("@")) return addFile(out, given.text.slice(1), ctx, deciding);
  out.pieces.push(given.text);
  return given.text;
}

function extractGh(given, ctx, out) {
  const route = ghRoute(given);
  const { sub } = route;
  const verb = ghVerb(route.verb);
  const words = separateAttached(route.words, sub === "api" ? 2 : 3, ghSpec(sub, verb));
  if (sub === "api") {
    for (let at = 2; at < words.length; at += 1) {
      const { name, value, used } = flagValue(words, at);
      if (name === "--input") out.pieces.push(...decodedFields(addFile(out, expand(value ?? "-", ctx.env).text, ctx, true)));
      else if (FIELD_FLAGS.has(name)) {
        const { key, body } = fieldParts(String(value ?? ""));
        out.pieces.push(...decodedFields(addValue(out, body, ctx, DECIDING.has(key) || key === "content"), key));
      } else continue;
      at += used;
    }
    return;
  }
  if (sub === "repo" && verb === "create" && pushesRepo(words)) out.deny ??= ctx.texts.hiddenPush;
  if (!GH_SENDS[sub]?.includes(verb)) {
    if (!isReadOnlyGh(sub, verb)) sweepGhWords(words, ctx, out, { addValue, addFile });
    return;
  }
  const kinds = ghFlagKinds(sub, verb);
  const operands = [];
  for (let at = 3; at < words.length; at += 1) {
    const { name, value, used } = flagValue(words, at);
    if (kinds.text.has(name)) addValue(out, value, ctx);
    else if (kinds.file.has(name)) addFile(out, expand(value ?? "-", ctx.env).text, ctx);
    else if (!kinds.value.has(name)) {
      if (name === "-" || !name.startsWith("-")) operands.push(name);
      continue;
    }
    at += used;
  }
  for (const path of ghFileOperands(sub, verb, operands)) addFile(out, expand(path, ctx.env).text, ctx);
}

function extractGit(words, ctx, out) {
  const { verb, at } = gitVerb(words);
  if (verb === "push" || (verb === "subtree" && words[at + 1] === "push") || verb === "send-pack") {
    if (words.some((word) => HIDDEN_PUSH.test(word))) out.deny = ctx.texts.hiddenPush;
    out.push = true;
    return;
  }
  if (verb !== "commit" && verb !== "tag") return;
  const { messages, files } = messageOperands(words, at + 1, verb);
  for (const message of messages) addValue(out, message, ctx);
  for (const file of files) addFile(out, expand(file, ctx.env).text, ctx, false, false);
}

function extractWords(given, ctx, out, forced = false) {
  const words = separateAttached(given, 1, SPECS[given[0]]);
  for (let at = 0; at < words.length; at += 1) {
    if (words[at] === "<") {
      out.unresolved.push("a redirect from standard input");
      at += 1;
    } else addValue(out, words[at], ctx);
  }
  const lenient = leniently(words, forced);
  for (const found of carrierPaths(words, { forced, lenient, ctx, expand: (text) => expand(text, ctx.env).text })) {
    if (found.hold === undefined) addFile(out, found.path, ctx, false, !lenient, lenient);
    else out.unresolved.push(found.hold);
  }
}

function extract(words, ctx, forced = false) {
  const out = empty();
  const start = words.findIndex((word) => !/^[A-Za-z_]\w*\+?=/.test(word));
  const rest = start < 0 ? [] : [programName(words[start]), ...words.slice(start + 1)];
  const prefixed = start < 0 ? words : words.slice(0, start);
  const command = rest[0] ?? "";
  if (command === "gh") {
    for (const assignment of prefixed) addValue(out, assignment, ctx);
    extractGh(rest, ctx, out);
  } else if (command === "git") {
    extractGit(rest, ctx, out);
    if (out.push && prefixed.some((word) => HIDDEN_PUSH.test(word))) out.deny = ctx.texts.hiddenPush;
  } else if (rest.length > 0 && (forced || readsAsSend(rest))) {
    for (const assignment of prefixed) addValue(out, assignment, ctx);
    extractWords(rest, ctx, out, forced);
  }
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

const isRelevant = (send) => send.pieces.length > 0 || send.unresolved.length > 0 || send.push || send.deny !== null || send.tooLarge;

function commandSends(command, ctx) {
  return readCall(command, { cwd: ctx.cwd }).flatMap((unit) => {
    const found = unit.segments.map((words) => extract(words, ctx, unit.network === true));
    if (!unit.send || found.some(isRelevant)) return found;
    return [...found, { ...empty(), unresolved: [UNREAD_SEND], command: "send", words: unit.segments[0] ?? ["send"] }];
  });
}

export async function decideOutbound({ client, hasUi = false, call, env = {}, cwd = process.cwd(), masker, texts, block = null, pushCheck = null, extraCheck = null, startedAt = Date.now(), now = Date.now, deadlineMs = DEADLINE_MS, read = readFileSync, stat = statSync, real = realpathSync }) {
  const ctx = { client, hasUi, env, cwd, masker, texts, block, read, stat, real };
  const quiet = { decision: "allow", reason: null, send: false };
  const sends = call.kind === "mcp" ? [{ pieces: strings(call.input), unresolved: [], tooLarge: false, push: false, deny: null, command: "mcp", words: ["mcp"] }] : commandSends(call.command, ctx);
  const relevant = sends.filter(isRelevant);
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
