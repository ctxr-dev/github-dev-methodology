import { echoedTexts, printfTexts } from "./printed-text.mjs";
import { inPlaceOperands } from "./in-place-editors.mjs";
import { tokenize } from "./tokenize.mjs";

const STDOUT_OPS = new Set([">", ">>", ">|", ">!", ">>!", "&>", "&>>", ">&"]);
const BOTH_STREAMS = new Set(["&>", "&>>"]);
const FD_TARGET = /^(?:\d+|-)$/;
const MAPFILE_KEY = /^mapfile\[([^\]]*)\]\+?=([\s\S]*)$/;

export const fileState = () => ({ written: new Map(), reads: [], expanded: new Set() });

function keyOf(value) {
  const trimmed = value.replace(/\/+$/, "");
  const key = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  return key === "" || key === "." || key === ".." ? null : key;
}

function stdinTexts(segments, index) {
  const segment = segments[index];
  const heredoc = segment.redirects.find((redirect) => redirect.heredoc !== null && (redirect.fd === null || redirect.fd === "0"));
  if (heredoc !== undefined) return [heredoc.heredoc.body];
  const here = segment.redirects.find((redirect) => redirect.op === "<<<" && redirect.target !== null);
  if (here !== undefined) return [`${here.target.value}\n`];
  return index > 0 && (segment.before === "|" || segment.before === "|&") ? produced(segments, index - 1) : null;
}

function produced(segments, index) {
  const segment = segments[index];
  const name = segment.program === null ? null : segment.program.name;
  const args = segment.words.slice(1);
  if (name === null) return segment.before === ")" ? null : [""];
  if (name === ":" || name === "true") return [""];
  if (name === "echo") return echoedTexts(args);
  if (name === "printf") return printfTexts(args);
  if (name === "tee" || (name === "cat" && args.every((word) => word.value.startsWith("-")))) return stdinTexts(segments, index);
  return null;
}

function entryOf(state, key) {
  if (!state.written.has(key)) state.written.set(key, { texts: new Set(), plain: new Set(), decoded: new Set(), copies: new Set(), opaque: false, disk: false });
  return state.written.get(key);
}

function record(state, key, texts) {
  const entry = entryOf(state, key);
  if (texts === null) {
    entry.opaque = true;
    return;
  }
  for (const text of texts) entry.texts.add(text);
  entry.plain.add(texts[0]);
  entry.decoded.add(texts[texts.length - 1]);
}

const stdoutOnly = (redirect) => redirect.fd === null || redirect.fd === "1" || BOTH_STREAMS.has(redirect.op);
const opensFile = (redirect) => redirect.target !== null && (redirect.op === "<>" || (STDOUT_OPS.has(redirect.op) && (redirect.op !== ">&" || !FD_TARGET.test(redirect.target.value))));

function redirectWrites(state, segments, index) {
  for (const redirect of segments[index].redirects) {
    if (!opensFile(redirect)) continue;
    const key = keyOf(redirect.target.value);
    if (key !== null) record(state, key, redirect.op !== "<>" && stdoutOnly(redirect) ? produced(segments, index) : null);
  }
}

function teeWrites(state, segments, index) {
  const texts = stdinTexts(segments, index);
  for (const word of segments[index].words.slice(1)) {
    const key = word.value.startsWith("-") ? null : keyOf(word.value);
    if (key !== null) record(state, key, texts);
  }
}

function copyOperands(args) {
  const operands = [];
  let directory = null;
  for (let at = 0; at < args.length; at += 1) {
    const value = args[at];
    if (value === "--") {
      operands.push(...args.slice(at + 1));
      break;
    }
    if (value === "-t" || value === "--target-directory") {
      directory = args[at + 1] ?? null;
      at += 1;
    } else if (value.startsWith("--target-directory=")) directory = value.slice("--target-directory=".length);
    else if (!value.startsWith("-") || value === "-") operands.push(value);
  }
  return { operands, directory };
}

function copyWrites(state, segment) {
  const { operands, directory } = copyOperands(segment.words.slice(1).map((word) => word.value));
  const sources = (directory === null ? operands.slice(0, -1) : operands).map(keyOf).filter((key) => key !== null);
  if (sources.length === 0) return;
  const last = operands.at(-1);
  const intoDirectory = directory !== null || sources.length > 1 || last.endsWith("/");
  const targets = new Set(intoDirectory ? sources : [keyOf(last)].filter((key) => key !== null));
  for (const target of targets) {
    const entry = entryOf(state, target);
    if (intoDirectory) entry.disk = true;
    for (const source of sources) if (source !== target) entry.copies.add(source);
  }
}

const firstWord = (raw) => tokenize(`echo ${raw}`).segments[0]?.words[1]?.value ?? "";

function mapfileWrites(state, segment) {
  const match = segment.words.length === 0 ? null : MAPFILE_KEY.exec(segment.words[0].raw);
  if (match === null) return;
  const key = keyOf(firstWord(match[1]));
  if (key !== null) record(state, key, [firstWord(match[2])]);
}

function inPlaceWrites(state, segment, name) {
  for (const operand of inPlaceOperands(name, segment.words.slice(1))) {
    const key = keyOf(operand);
    if (key !== null) record(state, key, null);
  }
}

export function noteWrites(state, call) {
  call.segments.forEach((segment, index) => {
    mapfileWrites(state, segment);
    redirectWrites(state, call.segments, index);
    const name = segment.program?.name;
    if (name === "tee") teeWrites(state, call.segments, index);
    else if (name === "cp" || name === "mv") copyWrites(state, segment);
    else inPlaceWrites(state, segment, name);
  });
}

export function watchRead(state, unit, word, flavor, name) {
  if (word.flags.glob || word.expands || word.quotedVariable) return;
  const key = keyOf(word.value);
  if (key !== null) state.reads.push({ unit, word, flavor, name, key, held: false });
}

const joined = (set) => [...set].join("");
const candidates = (entry) => [...new Set([...entry.texts, joined(entry.plain), joined(entry.decoded)])].filter((text) => text.trim() !== "");

function collect(state, key, seen = new Set()) {
  const found = { texts: new Set(), opaque: false };
  if (seen.has(key)) return found;
  seen.add(key);
  const entry = state.written.get(key);
  if (entry === undefined) return { texts: found.texts, opaque: true };
  const own = candidates(entry);
  found.opaque = entry.opaque || (entry.disk && own.length === 0);
  for (const text of own) found.texts.add(text);
  for (const source of entry.copies) {
    const inner = collect(state, source, seen);
    for (const text of inner.texts) found.texts.add(text);
    found.opaque = found.opaque || inner.opaque;
  }
  return found;
}

export function settleReads(state, expand, hold) {
  for (let again = true; again; ) {
    again = false;
    for (const read of state.reads) {
      if (!state.written.has(read.key)) continue;
      const found = collect(state, read.key);
      for (const text of found.texts) {
        const id = `${read.flavor}\u0000${text}`;
        if (state.expanded.has(id)) continue;
        state.expanded.add(id);
        expand(read, text);
        again = true;
      }
      if (found.opaque && !read.held) {
        read.held = true;
        hold(read);
        again = true;
      }
    }
  }
}
