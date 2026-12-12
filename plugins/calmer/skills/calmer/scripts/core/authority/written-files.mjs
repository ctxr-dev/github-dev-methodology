import { tokenize } from "./tokenize.mjs";

const STDOUT_OPS = new Set([">", ">>", ">|", ">!", ">>!", "&>", "&>>", ">&"]);
const BOTH_STREAMS = new Set(["&>", "&>>"]);
const FD_TARGET = /^(?:\d+|-)$/;
const ECHO_FLAG = /^-[neE]+$/;
const MAPFILE_KEY = /^mapfile\[([^\]]*)\]\+?=([\s\S]*)$/;
const CONVERSION = /%[-+ #0]*\d*(?:\.(\d*))?([a-zA-Z%])/g;
const ESCAPE = /\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|U([0-9a-fA-F]{1,8})|0([0-7]{0,3})|([1-7][0-7]{0,2})|([^]))/g;
const NAMED = { a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", '"': '"', "'": "'" };

export const fileState = () => ({ written: new Map(), reads: [], expanded: new Set() });

function keyOf(value) {
  const trimmed = value.replace(/\/+$/, "");
  const key = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  return key === "" || key === "." || key === ".." ? null : key;
}

const decode = (text) =>
  text.replace(ESCAPE, (whole, hex, small, large, zero, octal, named) => {
    if (hex !== undefined) return String.fromCharCode(parseInt(hex, 16));
    if (small !== undefined) return String.fromCodePoint(parseInt(small, 16));
    if (large !== undefined) return String.fromCodePoint(Math.min(parseInt(large, 16), 0x10ffff));
    if (zero !== undefined) return String.fromCharCode(parseInt(zero === "" ? "0" : zero, 8));
    if (octal !== undefined) return String.fromCharCode(parseInt(octal, 8));
    return NAMED[named] ?? whole;
  });

function printed(format, args) {
  let used = 0;
  const pass = () => {
    let out = "";
    let last = 0;
    for (const match of format.matchAll(CONVERSION)) {
      out += decode(format.slice(last, match.index));
      last = match.index + match[0].length;
      if (match[2] === "%") {
        out += "%";
        continue;
      }
      const arg = args[used] ?? "";
      used += 1;
      const value = match[2] === "b" ? decode(arg) : arg;
      out += match[1] === undefined || match[1] === "" ? value : value.slice(0, Number(match[1]));
    }
    return out + decode(format.slice(last));
  };
  let text = pass();
  while (used > 0 && used < args.length) text += pass();
  return text;
}

function echoed(args) {
  let at = 0;
  let newline = "\n";
  while (at < args.length && ECHO_FLAG.test(args[at].value)) {
    if (args[at].value.includes("n")) newline = "";
    at += 1;
  }
  const body = args.slice(at).map((word) => word.value).join(" ");
  const plain = body + newline;
  const decoded = decode(body) + newline;
  return decoded === plain ? [plain] : [plain, decoded];
}

function printfed(args) {
  const words = args[0]?.value === "--" ? args.slice(1) : args;
  if (words.length === 0 || words[0].value.startsWith("-")) return null;
  return [printed(words[0].value, words.slice(1).map((word) => word.value))];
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
  if (name === "echo") return echoed(args);
  if (name === "printf") return printfed(args);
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

export function noteWrites(state, call) {
  call.segments.forEach((segment, index) => {
    mapfileWrites(state, segment);
    redirectWrites(state, call.segments, index);
    const name = segment.program?.name;
    if (name === "tee") teeWrites(state, call.segments, index);
    else if (name === "cp" || name === "mv") copyWrites(state, segment);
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
