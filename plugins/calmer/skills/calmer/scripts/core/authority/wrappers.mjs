import { assignmentWord, splitEnvString, splitWord } from "./env-split.mjs";

const SPECS = {
  env: { values: "uCSPa", longValues: ["unset", "chdir", "split-string", "argv0"], longFlags: ["ignore-environment", "null", "debug", "block-signal", "default-signal", "ignore-signal", "list-signal-handling", "version", "help"], numeric: false, dirShort: "C", dirLong: ["chdir"], splitShort: "S", splitLong: ["split-string"], dashIsOption: true },
  command: { values: "", longValues: [], numeric: false },
  builtin: { values: "", longValues: [], numeric: false },
  exec: { values: "a", longValues: [], numeric: false },
  time: { values: "fo", longValues: ["format", "output"], numeric: false },
  timeout: { values: "sk", longValues: ["signal", "kill-after"], numeric: false, operands: 1 },
  nohup: { values: "", longValues: [], numeric: false },
  nice: { values: "n", longValues: ["adjustment"], numeric: true },
  sudo: { values: "CDgpRrTtUu", longValues: ["user", "group", "host", "prompt", "chdir", "close-from", "role", "type", "command-timeout", "other-user", "chroot"], numeric: false, dirShort: "D", dirLong: ["chdir"] },
  xargs: { values: "IJnLPsdEaRS", longValues: ["max-args", "max-procs", "delimiter", "arg-file", "max-chars", "max-lines", "process-slot-var"], numeric: false },
  doas: { values: "uC", longValues: [], numeric: false },
  setsid: { values: "", longValues: [], numeric: false },
  unbuffer: { values: "", longValues: [], numeric: false },
  busybox: { values: "", longValues: [], numeric: false },
  caffeinate: { values: "tw", longValues: [], numeric: false },
  stdbuf: { values: "ioe", longValues: ["input", "output", "error"], numeric: false },
  ionice: { values: "cnpPu", longValues: ["class", "classdata", "pid", "pgid", "uid"], numeric: false },
  taskset: { values: "c", longValues: ["cpu-list"], numeric: false, operands: 1, operandsUnless: /^(-[a-zA-Z]*c|--cpu-list)/ },
  flock: { values: "wEc", longValues: ["timeout", "conflict-exit-code", "command"], numeric: false, operands: 1, splitShort: "c", splitLong: ["command"], textAfterOperand: ["-c", "--command"] },
  noglob: { values: "", longValues: [], numeric: false },
  nocorrect: { values: "", longValues: [], numeric: false },
  coproc: { values: "", longValues: [], numeric: false },
  repeat: { values: "", longValues: [], numeric: false, operands: 1 },
};

export const WRAPPERS = new Set([...Object.keys(SPECS), "eval", "launchctl"]);

const asSplit = (word, text) => ({ text, dynamic: word.expands || word.quotedVariable });

function canonicalLong(name, spec) {
  if (spec.longFlags === undefined) return name;
  const names = [...spec.longValues, ...spec.longFlags];
  if (names.includes(name)) return name;
  const matches = names.filter((candidate) => candidate.startsWith(name));
  return matches.length === 1 ? matches[0] : name;
}

function readLong(args, i, spec, found) {
  const word = args[i];
  const text = word.value;
  const attached = text.includes("=");
  const name = canonicalLong(text.slice(2).split("=")[0], spec);
  const takesNext = !attached && spec.longValues.includes(name);
  if (spec.splitLong?.includes(name)) {
    const valueWord = attached ? word : args[i + 1] ?? null;
    if (valueWord !== null) found.split = asSplit(valueWord, attached ? text.slice(text.indexOf("=") + 1) : valueWord.value);
  }
  if (spec.dirLong?.includes(name)) {
    const valueWord = attached ? word : args[i + 1] ?? null;
    if (valueWord !== null) found.dirs.push({ word: valueWord, attached: attached ? text.slice(text.indexOf("=") + 1) : null });
  }
  return takesNext ? 2 : 1;
}

function readShortCluster(args, i, spec, found) {
  const word = args[i];
  const text = word.value;
  for (let j = 1; j < text.length; j += 1) {
    if (!spec.values.includes(text[j])) continue;
    const attached = text.slice(j + 1);
    if (spec.dirShort?.includes(text[j])) {
      const valueWord = attached !== "" ? word : args[i + 1] ?? null;
      if (valueWord !== null) found.dirs.push({ word: valueWord, attached: attached !== "" ? attached : null });
    }
    if (spec.splitShort?.includes(text[j])) {
      const valueWord = attached !== "" ? word : args[i + 1] ?? null;
      if (valueWord !== null) found.split = asSplit(valueWord, attached !== "" ? attached : valueWord.value);
    }
    return attached === "" ? 2 : 1;
  }
  return 1;
}

function scan(args, spec) {
  const found = { options: [], split: null, dirs: [] };
  let i = 0;
  while (i < args.length && found.split === null) {
    const text = args[i].value;
    if (text === "--") {
      i += 1;
      break;
    }
    if (text === "-" && spec.dashIsOption) {
      found.options.push(text);
      i += 1;
      continue;
    }
    if (!text.startsWith("-") || text === "-") break;
    found.options.push(text);
    if (text.startsWith("--")) i += readLong(args, i, spec, found);
    else if (spec.numeric && /^-\d+$/.test(text)) i += 1;
    else i += readShortCluster(args, i, spec, found);
  }
  return { index: Math.min(i, args.length), ...found };
}

const MAX_ENV_SPLITS = 8;
const PLAIN_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const NAMED_ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/;
const envText = (word) => word.envText ?? word.value;
const isDynamic = (word) => word.expands || word.quotedVariable;

function asAssignment(word) {
  if (PLAIN_ASSIGNMENT.test(word.raw)) return word;
  const named = NAMED_ASSIGNMENT.exec(envText(word));
  return named === null ? null : assignmentWord(named[1], named[2], isDynamic(word));
}

function settleEnv(rest, options, dirs) {
  const assignments = [];
  let index = 0;
  while (index < rest.length && envText(rest[index]).includes("=")) {
    const assignment = asAssignment(rest[index]);
    if (assignment !== null) assignments.push(assignment);
    index += 1;
  }
  return { inner: [...assignments, ...rest.slice(index)], options, split: null, dirs, deep: false };
}

function unwrapEnv(words) {
  const options = [];
  const dirs = [];
  let args = words.slice(1);
  for (let round = 0; round <= MAX_ENV_SPLITS; round += 1) {
    const found = scan(args, SPECS.env);
    options.push(...found.options);
    dirs.push(...found.dirs);
    const rest = args.slice(found.index);
    if (found.split === null) return settleEnv(rest, options, dirs);
    args = [...splitEnvString(found.split.text, found.split.dynamic).map(splitWord), ...rest];
  }
  return { inner: [], options, split: null, dirs, deep: true };
}

export function unwrapWords(name, words) {
  if (name === "env") return unwrapEnv(words);
  const args = words.slice(1);
  if (name === "launchctl") return { inner: args[0]?.value === "asuser" ? args.slice(2) : [], options: [], split: null, dirs: [] };
  const spec = SPECS[name];
  const { index, options, split, dirs } = scan(args, spec);
  let inner = args.slice(index);
  if (spec.operands !== undefined && !options.some((option) => spec.operandsUnless?.test(option))) inner = inner.slice(spec.operands);
  if (split === null && spec.textAfterOperand?.includes(inner[0]?.value) && inner[1] !== undefined) return { inner: inner.slice(2), options, split: asSplit(inner[1], inner[1].value), dirs };
  if (name === "command" && options.some((option) => /^-[a-zA-Z]*[vV]/.test(option))) inner = [];
  return { inner, options, split, dirs };
}
