import { lex } from "./lexer.mjs";
import { matchClose, skipBacktick, skipDouble, skipSingle } from "./scan.mjs";

const POWERSHELL_NAMES = new Set(["pwsh", "powershell", "pwsh-preview"]);
const EXPRESSION_NAMES = new Set(["iex", "invoke-expression"]);
const START_NAMES = new Set(["start-process", "saps", "start"]);
const SCRIPT_NAME = /\.ps1$/i;
const COMMAND_FLAG = /^-c(o(m(m(a(n(d)?)?)?)?)?)?$/i;
const FLAG_SHAPE = /^[-/]([A-Za-z]+)(?::(.*))?$/s;
const START_FLAG_SHAPE = /^-([A-Za-z]+)(?::(.*))?$/s;
const CMD_FLAG = /^\/([A-Za-z?])(?::.*)?$/;
const CMD_VARIABLE = /%[^%\s]+%|![^!\s]+!/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const POWERSHELL_FLAGS = [
  ["command", "rest"], ["commandwithargs", "rest"], ["encodedcommand", "value"], ["file", "file"],
  ["executionpolicy", "value"], ["workingdirectory", "value"], ["windowstyle", "value"], ["configurationname", "value"],
  ["configurationfile", "value"], ["custompipename", "value"], ["settingsfile", "value"], ["psconsolefile", "value"],
  ["encodedarguments", "value"], ["inputformat", "value"], ["outputformat", "value"], ["version", "version"],
  ["interactive", "flag"], ["login", "flag"], ["mta", "flag"], ["noexit", "flag"], ["nologo", "flag"], ["noprofile", "flag"],
  ["noninteractive", "flag"], ["noprofileloadtime", "flag"], ["sshservermode", "flag"], ["sta", "flag"],
];
const POWERSHELL_ALIASES = { cwa: "commandwithargs", ec: "encodedcommand", wd: "workingdirectory", ep: "executionpolicy", if: "inputformat", in: "inputformat", of: "outputformat", o: "outputformat", ea: "encodedarguments", config: "configurationname", noe: "noexit", nol: "nologo", nop: "noprofile", noni: "noninteractive", w: "windowstyle", win: "windowstyle", v: "version" };
const START_VALUES = ["filepath", "argumentlist", "workingdirectory", "verb", "windowstyle", "credential", "redirectstandardinput", "redirectstandardoutput", "redirectstandarderror", "environment"];
const START_SWITCHES = ["wait", "passthru", "nonewwindow", "loaduserprofile", "usenewenvironment"];
const START_ALIASES = { args: "argumentlist", wd: "workingdirectory" };

const baseOf = (name) => name.replace(/\.exe$/, "");
const textWord = (word, value) => ({ value, raw: value, parts: [{ kind: "bare", text: value }], expands: word.expands, quotedVariable: word.quotedVariable, flags: word.flags });
const joined = (words) => words.map((word) => word.value).join(" ");
const isStatic = (word) => !word.expands && !word.quotedVariable;
const COMPUTED_WORD = /^(?:[([]|@\(|\$\()/;
const isComputed = (words) => words.some((word) => COMPUTED_WORD.test(word.raw) || word.raw === "+");
const computedAction = (words) => unresolvedAction("unresolved-carrier", joined(words));
const textAction = (via, text, words = null) => ({ type: "text", via, text, powershell: words !== null && words.every(isStatic) });
const unresolvedAction = (code, detail, conditional = false) => ({ type: "unresolved", code, detail, conditional });

export function powerShellKind(name) {
  const base = baseOf(name);
  if (POWERSHELL_NAMES.has(base) || name.endsWith("pwsh.exe") || name.endsWith("powershell.exe")) return "pwsh";
  if (base === "cmd" || name.endsWith("cmd.exe")) return "cmd";
  if (EXPRESSION_NAMES.has(base)) return "iex";
  return START_NAMES.has(base) ? "start" : null;
}

const viaOf = (name) => (name.includes("powershell") ? "powershell -c" : "pwsh -c");

export function decodeEncoded(value) {
  if (!BASE64.test(value) || value.length % 4 !== 0) return null;
  const bytes = Buffer.from(value, "base64");
  if (bytes.length === 0 || bytes.length % 2 !== 0) return null;
  const text = bytes.toString("utf16le");
  return text.includes("\uFFFD") || text.includes("\0") ? null : text;
}

function powerShellFlag(name) {
  const lower = name.toLowerCase();
  const exact = POWERSHELL_FLAGS.find(([canonical]) => canonical === lower);
  if (exact !== undefined) return exact;
  const alias = POWERSHELL_ALIASES[lower];
  return POWERSHELL_FLAGS.find(([canonical]) => canonical === (alias ?? lower)) ?? POWERSHELL_FLAGS.find(([canonical]) => canonical.startsWith(lower)) ?? null;
}

function readPowerShell(args) {
  for (let i = 0; i < args.length; i += 1) {
    const text = args[i].value;
    if (text === "-") return { mode: "command", words: [], dash: true };
    const shape = FLAG_SHAPE.exec(text);
    if (shape === null) return { mode: "positional", words: args.slice(i) };
    const flag = powerShellFlag(shape[1]);
    if (flag === null) continue;
    const attached = shape[2];
    const [name, kind] = flag;
    if (kind === "rest") {
      const words = attached === undefined ? args.slice(i + 1) : [textWord(args[i], attached), ...args.slice(i + 1)];
      return { mode: "command", words, dash: words.length === 1 && words[0].value === "-" };
    }
    if (kind === "file") return { mode: "file", words: [attached === undefined ? args[i + 1] : textWord(args[i], attached)].filter((word) => word !== undefined) };
    if (name === "encodedcommand") return { mode: "encoded", words: [attached === undefined ? args[i + 1] : textWord(args[i], attached)].filter((word) => word !== undefined) };
    if (kind === "value" && attached === undefined) i += 1;
    else if (kind === "version" && attached === undefined && /^\d+(\.\d+)*$/.test(args[i + 1]?.value ?? "")) i += 1;
  }
  return { mode: null, words: [] };
}

function pwshActions(name, args, context) {
  const read = readPowerShell(args);
  const via = viaOf(name);
  if (read.mode === "command") {
    if (read.dash) return context.stdin === null ? [] : [textAction(`${via} stdin`, context.stdin.text)];
    if (isComputed(read.words)) return [computedAction(read.words)];
    return read.words.length === 0 ? [] : [textAction(via, joined(read.words), read.words)];
  }
  if (read.mode === "file") return read.words.length === 0 ? [] : [{ type: "script", word: read.words[0], name: baseOf(name) }];
  if (read.mode === "positional") return [{ type: "file-or-text", word: read.words[0], text: joined(read.words), name: baseOf(name), via }];
  if (read.mode !== "encoded") return [];
  const word = read.words[0];
  if (word === undefined || word.expands || word.quotedVariable) return [unresolvedAction("unresolved-carrier", word?.raw ?? "-EncodedCommand")];
  const text = decodeEncoded(word.value);
  return text === null ? [unresolvedAction("unresolved-carrier", word.value)] : [textAction(via, text, [])];
}

function cmdActions(args) {
  for (let i = 0; i < args.length; i += 1) {
    const shape = CMD_FLAG.exec(args[i].value);
    if (shape === null) return [];
    if (!"crk".includes(shape[1].toLowerCase()) || args[i].value.length !== 2) continue;
    const text = joined(args.slice(i + 1)).replace(/\^(.)/gs, "$1");
    if (text === "") return [];
    return [textAction("cmd /c", text), ...(CMD_VARIABLE.test(text) ? [unresolvedAction("unparsable", text, true)] : [])];
  }
  return [];
}

function expressionActions(args, context) {
  const operands = args.length > 0 && COMMAND_FLAG.test(args[0].value) ? args.slice(1) : args;
  if (operands.length > 0) return [isComputed(operands) ? computedAction(operands) : textAction("iex", joined(operands), operands)];
  return context.piped ? [unresolvedAction("unresolved-carrier", "iex")] : [];
}

function startFlag(name) {
  const lower = name.toLowerCase();
  const alias = START_ALIASES[lower] ?? lower;
  const names = [...START_VALUES, ...START_SWITCHES];
  return names.includes(alias) ? alias : names.find((candidate) => candidate.startsWith(alias)) ?? null;
}

function listText(word) {
  return word.parts.map((part) => (part.kind === "bare" && !part.live ? part.text.replaceAll(",", " ") : part.text)).join("");
}

function arrayText(source, end) {
  const open = /^\s*\(/.exec(source.slice(end));
  if (open === null) return null;
  const from = end + open[0].length;
  const close = matchClose(source, from, "(", ")");
  const inner = source.slice(from, close < 0 ? source.length : close);
  return lex(inner).tokens.filter((token) => token.type === "word").map(listText).join(" ");
}

function startOperands(args) {
  const found = { program: null, list: null, positional: [] };
  for (let i = 0; i < args.length; i += 1) {
    const shape = START_FLAG_SHAPE.exec(args[i].value);
    if (shape === null) {
      found.positional.push(args[i]);
      continue;
    }
    const flag = startFlag(shape[1]);
    if (flag === null || START_SWITCHES.includes(flag)) continue;
    const value = shape[2] === undefined ? args[i + 1] : textWord(args[i], shape[2]);
    if (shape[2] === undefined) i += 1;
    if (value === undefined) continue;
    if (flag === "filepath") found.program = value;
    else if (flag === "argumentlist") found.list = value;
  }
  return found;
}

function startActions(args, context) {
  const found = startOperands(args);
  const positional = found.positional.filter((word) => word.value !== "");
  const program = found.program ?? positional.shift() ?? null;
  const list = found.list ?? positional.shift() ?? null;
  if (program === null) return [];
  if (isComputed(list === null ? [program] : [program, list])) return [computedAction([program, ...(list === null ? [] : [list])])];
  const listed = list === null ? "" : list.raw === "@" ? arrayText(context.source, context.end) ?? "" : listText(list);
  return [textAction("Start-Process", `${program.value} ${listed}`.trim())];
}

export function powerShellActions(kind, name, args, context) {
  if (kind === "pwsh") return pwshActions(name, args, context);
  if (kind === "cmd") return cmdActions(args);
  if (kind === "iex") return expressionActions(args, context);
  return startActions(args, context);
}

export const looksLikePowerShellScript = (value) => SCRIPT_NAME.test(value);

function bracesOf(token) {
  const found = [];
  const raw = token.raw;
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw[i];
    if (c === "\\") i += 1;
    else if (c === "'") i = skipSingle(raw, i);
    else if (c === '"') i = skipDouble(raw, i);
    else if (c === "`") i = skipBacktick(raw, i);
    else if (c === "$" && (raw[i + 1] === "(" || raw[i + 1] === "{")) {
      const end = matchClose(raw, i + 2, raw[i + 1], raw[i + 1] === "(" ? ")" : "}");
      i = end < 0 ? raw.length : end;
    } else if (c === "{" || c === "}") found.push({ char: c, at: token.start + i });
  }
  return found;
}

export function scriptBlocks(call) {
  const blocks = [];
  const open = [];
  let recording = 0;
  call.tokens.forEach((token, index) => {
    if (token.type !== "word") return;
    const startsSegment = index === 0 || call.tokens[index - 1].type === "op";
    for (const brace of bracesOf(token)) {
      if (brace.char === "{") {
        const recorded = recording === 0 && !(startsSegment && brace.at === token.start);
        open.push({ at: brace.at, recorded });
        if (recorded) recording += 1;
      } else {
        const closed = open.pop();
        if (closed?.recorded !== true) continue;
        recording -= 1;
        const inner = call.text.slice(closed.at + 1, brace.at);
        if (/\s/.test(inner.trim())) blocks.push({ text: inner, from: closed.at, to: brace.at });
      }
    }
  });
  return blocks;
}

const startOfSegment = (tokens, index) => {
  let start = index;
  while (start > 0 && tokens[start - 1].type === "word") start -= 1;
  return start;
};

const carrierHead = (token) => powerShellKind(token.value.toLowerCase().replace(/^.*[\\/]/, ""));

export function computedCarrierSites(call) {
  const sites = [];
  call.tokens.forEach((token, index) => {
    const next = call.tokens[index + 1];
    if (next?.type !== "op" || next.op !== "(") return;
    if (token.type === "op") {
      if (token.op === "&") sites.push("& (");
      return;
    }
    const start = startOfSegment(call.tokens, index);
    const kind = carrierHead(call.tokens[start]);
    if (kind !== null && kind !== "cmd" && (start === index || token.raw.startsWith("-"))) sites.push(`${call.tokens[start].raw} ... (`);
  });
  return sites;
}

export const withoutPlainVariable = (unit, segment, blocks) => {
  const inPowerShell = unit.flavor === "powershell" || blocks.some((block) => segment.start >= block.from && segment.start <= block.to);
  return inPowerShell && segment.variableCommand && segment.before !== "&" ? { ...segment, variableCommand: false } : segment;
};
