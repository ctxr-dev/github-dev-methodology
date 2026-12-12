import { readConfigForm } from "./config-form.mjs";
import { CALMER_SCRIPT, isShellName, readInterpreter } from "./interpreters.mjs";
import { compileCommand } from "./option-tables.mjs";
import { optionsNamed, readOptions } from "./options.mjs";
import { DYNAMIC, maskedValue } from "./words.mjs";
import { WRAPPERS } from "./wrappers.mjs";

const GIT_ALLOWED = new Set(["--no-pager", "-P", "--no-optional-locks"]);
const GIT_VERB_FLAGS = new Map([["--version", "version"], ["--help", "help"]]);
const GIT_EXTERNAL_VERBS = ["http-push", "subtree"];
const flagOption = (long, short, value) => ({ long, short, value, negatable: false });
const GH_ROOT = compileCommand([flagOption("repo", "R", "required"), flagOption("help", null, "optional"), flagOption("version", null, "optional")]);
const CALMER_TABLE = compileCommand([flagOption("apply", null, "required"), flagOption("cwd", null, "required"), flagOption("json", null, "none"), flagOption("help", null, "none")]);

const dataCarriers = (options) => new Set(options.filter((option) => option.data).map((option) => option.valueWord ?? option.word));

function unreadableWords(words, options) {
  const data = dataCarriers(options);
  return {
    unreadable: words.filter((word) => word.unreadable && !data.has(word)),
    quotedVariables: words.filter((word) => word.quotedVariable && !word.unreadable && !data.has(word)),
  };
}

function readGlobal(rest) {
  const global = { words: [], dirs: [], noPager: false, noOptionalLocks: false, other: [] };
  let i = 0;
  for (; i < rest.length; i += 1) {
    const word = rest[i];
    const text = word.value;
    if (text === "-C" && i + 1 < rest.length) {
      global.dirs.push(rest[i + 1]);
      global.words.push(word, rest[i + 1]);
      i += 1;
    } else if (GIT_ALLOWED.has(text)) {
      global.words.push(word);
      if (text === "--no-optional-locks") global.noOptionalLocks = true;
      else global.noPager = true;
    } else if (GIT_VERB_FLAGS.has(text) || !text.startsWith("-") || text === "-") break;
    else {
      global.words.push(word);
      global.other.push(word);
    }
  }
  return { global, index: i };
}

export function readGitCommand(words, tables) {
  const rest = words.slice(1);
  const { global, index } = readGlobal(rest);
  const verbWord = rest[index] ?? null;
  const verb = verbWord === null ? null : GIT_VERB_FLAGS.get(verbWord.value) ?? verbWord.value;
  const args = rest.slice(index + 1);
  const table = verb === null ? null : tables.git.verbs.get(verb) ?? null;
  const read = readOptions(args, table, "git");
  return {
    tool: "git",
    program: words[0],
    global,
    verb,
    verbWord,
    verbUnreadable: verbWord !== null && (verbWord.unreadable || verbWord.quotedVariable),
    builtin: verb !== null && tables.git.builtins.has(verb),
    known: table !== null,
    args,
    options: read.options,
    operands: read.operands,
    values: read.values,
    terminator: read.terminator,
    config: verb === "config" ? readConfigForm(args) : null,
    ...unreadableWords([...global.words, ...args], read.options),
  };
}

const plainOperands = (rest) => readOptions(rest, GH_ROOT, "gh").operands;

function operandsAfterFlags(rest) {
  const operands = [];
  for (let at = 0; at < rest.length; at += 1) {
    const text = rest[at].value;
    if (text === "--") break;
    const flag = text.startsWith("--") || (text.startsWith("-") && text.length === 2);
    if (!flag) {
      if (!text.startsWith("-")) operands.push(rest[at]);
    } else if (!text.includes("=")) {
      if (rest.length - at <= 2) break;
      at += 1;
    }
  }
  return operands;
}

function ghPath(operands, gh) {
  let canonical = "";
  const pathWords = [];
  for (const word of operands) {
    const candidate = canonical === "" ? word.value : `${canonical} ${word.value}`;
    if (gh.aliasPaths.has(candidate)) canonical = gh.aliasPaths.get(candidate);
    else if (gh.known.has(candidate)) canonical = candidate;
    else break;
    pathWords.push(word);
  }
  const open = canonical === "" || gh.groups.has(canonical);
  return { canonical, pathWords, unknownVerb: open ? operands[pathWords.length] ?? null : null };
}

export function readGhCommand(words, tables, operandsOf = plainOperands) {
  const gh = tables.gh;
  const rest = words.slice(1);
  const { canonical, pathWords, unknownVerb } = ghPath(operandsOf(rest), gh);
  const table = canonical === "" ? GH_ROOT : gh.commands.get(canonical) ?? GH_ROOT;
  const read = readOptions(rest, table, "gh");
  const repo = optionsNamed(read.options, "repo").at(-1) ?? null;
  const verbWord = unknownVerb ?? pathWords.at(-1) ?? null;
  return {
    tool: "gh",
    program: words[0],
    path: canonical === "" ? [] : canonical.split(" "),
    canonical,
    pathWords,
    unknownVerb,
    topLevelUnknown: pathWords.length === 0 && unknownVerb !== null,
    verbWord,
    verbUnreadable: verbWord !== null && (verbWord.unreadable || verbWord.quotedVariable),
    args: rest,
    options: read.options,
    operands: read.operands.filter((word) => !pathWords.includes(word) && word !== unknownVerb),
    values: read.values,
    terminator: read.terminator,
    repo: repo === null ? null : repo.value,
    ...unreadableWords(rest, read.options),
  };
}

export function readCalmerCommand(words, via) {
  const rest = words.slice(1);
  const read = readOptions(rest, CALMER_TABLE, "gh");
  const flag = (name) => optionsNamed(read.options, name).at(-1) ?? null;
  return {
    tool: "calmer",
    program: words[0],
    via,
    global: { cwd: flag("cwd"), json: flag("json") !== null, help: flag("help") !== null },
    apply: flag("apply"),
    path: read.operands.slice(0, 2).map((word) => word.value),
    args: rest,
    options: read.options,
    operands: read.operands,
    values: read.values,
    terminator: read.terminator,
    ...unreadableWords(rest, read.options),
  };
}

function nodeCalmer(words, name) {
  const interpreter = name === "node" || name === "nodejs" ? readInterpreter(name, words.slice(1)) : null;
  const script = interpreter?.script ?? null;
  if (script === null || script.value.split("/").pop() !== CALMER_SCRIPT) return null;
  return readCalmerCommand(words.slice(words.indexOf(script)), "node");
}

function speculative(words, tables) {
  if (words.length < 2) return [];
  const mark = (command) => ({ ...command, speculative: true });
  return [mark(readGitCommand(words, tables)), mark(readGhCommand(words, tables)), mark(readCalmerCommand(words, "unknown"))];
}

function ghReadings(words, tables) {
  const plain = readGhCommand(words, tables);
  const skipping = readGhCommand(words, tables, operandsAfterFlags);
  return plain.canonical === skipping.canonical && plain.unknownVerb === skipping.unknownVerb ? [plain] : [plain, skipping];
}

export function readCommands(segment, tables) {
  const program = segment.program;
  if (program === null || program.dynamic) return [];
  const words = segment.words;
  const name = program.name;
  if (name === "git") return [readGitCommand(words, tables)];
  if (name === "gh") return ghReadings(words, tables);
  if (name === "calmer") return [readCalmerCommand(words, "binary")];
  const viaNode = nodeCalmer(words, name);
  if (viaNode !== null) return [viaNode];
  if (isShellName(name) || readInterpreter(name, []) !== null || WRAPPERS.has(name)) return [];
  return speculative(words, tables);
}

const escaped = (char) => char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const childrenOf = (parent, gh) => [...gh.known].filter((path) => path.includes(" ") === (parent !== "") && path.startsWith(parent === "" ? "" : `${parent} `) && path.split(" ").length === (parent === "" ? 1 : parent.split(" ").length + 1)).map((path) => path.split(" ").at(-1));

export function candidateVerbs(command, tables) {
  const word = command.tool === "git" ? command.verbWord : command.tool === "gh" ? command.unknownVerb ?? command.verbWord : null;
  if (word === null || !(word.unreadable || word.quotedVariable)) return [];
  const regex = new RegExp(`^${[...maskedValue(word)].map((char) => (char === DYNAMIC ? ".*" : escaped(char))).join("")}$`);
  const pool = command.tool === "git" ? [...tables.git.verbs.keys(), ...tables.git.builtins, ...GIT_EXTERNAL_VERBS] : childrenOf(command.unknownVerb === null ? command.path.slice(0, -1).join(" ") : command.canonical, tables.gh);
  return [...new Set(pool)].filter((name) => regex.test(name));
}
