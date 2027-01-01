import { assignmentWord, splitEnvString, splitWord } from "./env-split.mjs";

const SPECS = {
  env: { values: "uCSPa", longValues: ["unset", "chdir", "split-string", "argv0"], longFlags: ["ignore-environment", "null", "debug", "block-signal", "default-signal", "ignore-signal", "list-signal-handling", "version", "help"], numeric: false, dirShort: "C", dirLong: ["chdir"], splitShort: "S", splitLong: ["split-string"], dashIsOption: true },
  command: { values: "", longValues: [], longFlags: [], numeric: false },
  builtin: { values: "", longValues: [], longFlags: [], numeric: false },
  exec: { values: "a", longValues: [], longFlags: [], numeric: false },
  time: { values: "fo", longValues: ["format", "output"], longFlags: ["append", "portability", "quiet", "verbose", "help", "version"], numeric: false },
  timeout: { values: "sk", longValues: ["signal", "kill-after"], longFlags: ["foreground", "preserve-status", "verbose", "help", "version"], numeric: false, operands: 1 },
  nohup: { values: "", longValues: [], longFlags: ["help", "version"], numeric: false },
  nice: { values: "n", longValues: ["adjustment"], longFlags: ["help", "version"], numeric: true },
  sudo: { values: "CDgpRrTtUu", longValues: ["user", "group", "host", "prompt", "chdir", "close-from", "role", "type", "command-timeout", "other-user", "chroot", "login-class", "auth-type"], longFlags: ["askpass", "background", "bell", "edit", "help", "list", "login", "non-interactive", "no-update", "preserve-env", "preserve-groups", "remove-timestamp", "reset-timestamp", "set-home", "shell", "stdin", "validate", "version"], numeric: false, dirShort: "D", dirLong: ["chdir"] },
  xargs: { values: "IJnLPsdEaRS", longValues: ["max-args", "max-procs", "delimiter", "arg-file", "max-chars", "process-slot-var"], longFlags: ["max-lines", "eof", "replace", "exit", "interactive", "no-run-if-empty", "null", "open-tty", "show-limits", "verbose", "help", "version"], numeric: false },
  doas: { values: "uC", longValues: [], longFlags: [], numeric: false },
  su: { values: "cgGsw", longValues: ["command", "session-command", "group", "supp-group", "shell", "whitelist-environment"], longFlags: ["login", "preserve-environment", "pty", "fast", "help", "version"], numeric: false, dashIsOption: true, splitShort: "c", splitLong: ["command", "session-command"], userFirst: true },
  runuser: { values: "cgGsuw", longValues: ["command", "session-command", "group", "supp-group", "shell", "user", "whitelist-environment"], longFlags: ["login", "preserve-environment", "pty", "fast", "help", "version"], numeric: false, dashIsOption: true, splitShort: "c", splitLong: ["command", "session-command"], userFirst: true },
  pkexec: { values: "u", longValues: ["user"], longFlags: ["keep-cwd", "disable-internal-agent", "help", "version"], numeric: false },
  setsid: { values: "", longValues: [], longFlags: ["ctty", "fork", "wait", "help", "version"], numeric: false },
  unbuffer: { values: "", longValues: [], longFlags: [], numeric: false },
  busybox: { values: "", longValues: [], longFlags: [], numeric: false },
  caffeinate: { values: "tw", longValues: [], longFlags: [], numeric: false },
  stdbuf: { values: "ioe", longValues: ["input", "output", "error"], longFlags: ["help", "version"], numeric: false },
  ionice: { values: "cnpPu", longValues: ["class", "classdata", "pid", "pgid", "uid"], longFlags: ["ignore", "help", "version"], numeric: false },
  taskset: { values: "c", longValues: ["cpu-list"], longFlags: ["all-tasks", "pid", "help", "version"], numeric: false, operands: 1, operandsUnless: /^(-[a-zA-Z]*c|--cpu-list)/ },
  flock: { values: "wEc", longValues: ["timeout", "conflict-exit-code", "command"], longFlags: ["shared", "exclusive", "unlock", "nonblock", "close", "no-fork", "verbose", "fcntl", "help", "version"], longAliases: { nonblocking: "nonblock", nb: "nonblock", wait: "timeout" }, numeric: false, operands: 1, splitShort: "c", splitLong: ["command"], textAfterOperand: ["-c", "--command"] },
  noglob: { values: "", longValues: [], longFlags: [], numeric: false },
  nocorrect: { values: "", longValues: [], longFlags: [], numeric: false },
  coproc: { values: "", longValues: [], longFlags: [], numeric: false },
  repeat: { values: "", longValues: [], longFlags: [], numeric: false, operands: 1 },
  zpty: { values: "", longValues: [], longFlags: [], numeric: false, operands: 1 },
};

const GNU_PREFIXED = new Map([["gtimeout", "timeout"], ["genv", "env"], ["gnohup", "nohup"], ["gnice", "nice"], ["gstdbuf", "stdbuf"]]);

for (const [gnu, plain] of GNU_PREFIXED) SPECS[gnu] = SPECS[plain];

export const canonicalWrapper = (name) => GNU_PREFIXED.get(name) ?? name;

export const WRAPPERS = new Set([...Object.keys(SPECS), "eval", "launchctl"]);

const asSplit = (word, text) => ({ text, dynamic: word.expands || word.quotedVariable });

function canonicalLong(name, spec) {
  if (name === "") return null;
  const aliases = spec.longAliases ?? {};
  const names = [...spec.longValues, ...spec.longFlags, ...Object.keys(aliases)];
  const pool = names.includes(name) ? [name] : names.filter((candidate) => candidate.startsWith(name));
  const canonical = new Set(pool.map((candidate) => aliases[candidate] ?? candidate));
  return canonical.size === 1 ? [...canonical][0] : null;
}

function readLong(args, i, spec, found) {
  const word = args[i];
  const text = word.value;
  const attached = text.includes("=");
  const name = canonicalLong(text.slice(2).split("=")[0], spec);
  if (name === null) {
    found.options.push(text);
    found.unknown = true;
    return 1;
  }
  found.options.push(`--${name}${attached ? text.slice(text.indexOf("=")) : ""}`);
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
  const found = { options: [], split: null, dirs: [], unknown: false };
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
    if (spec.numeric && /^-(?:-|\+)?\d+$/.test(text)) {
      found.options.push(text);
      i += 1;
    } else if (text.startsWith("--")) {
      i += readLong(args, i, spec, found);
    } else {
      found.options.push(text);
      i += readShortCluster(args, i, spec, found);
    }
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
  const alternatives = [];
  let index = 0;
  while (index < rest.length && envText(rest[index]).includes("=")) {
    if (envText(rest[index]).startsWith("=")) alternatives.push(rest.slice(index));
    const assignment = asAssignment(rest[index]);
    if (assignment !== null) assignments.push(assignment);
    index += 1;
  }
  return { inner: [...assignments, ...rest.slice(index)], alternatives, options, split: null, dirs, deep: false };
}

function unwrapEnv(words) {
  const options = [];
  const dirs = [];
  let unknownOption = false;
  let args = words.slice(1);
  for (let round = 0; round <= MAX_ENV_SPLITS; round += 1) {
    const found = scan(args, SPECS.env);
    options.push(...found.options);
    dirs.push(...found.dirs);
    unknownOption ||= found.unknown;
    const rest = args.slice(found.index);
    if (found.split === null) return { ...settleEnv(rest, options, dirs), unknownOption };
    args = [...splitEnvString(found.split.text, found.split.dynamic).map(splitWord), ...rest];
  }
  return { inner: [], options, split: null, dirs, deep: true, unknownOption };
}

const namesUser = (options, spec) => options.some((option) => (option.startsWith("--") ? /^--user(?:=|$)/.test(option) : [...option.slice(1)].find((letter) => spec.values.includes(letter)) === "u"));

function unwrapUserFirst(spec, args) {
  const options = [];
  let unknownOption = false;
  let rest = args;
  while (rest.length > 0) {
    const found = scan(rest, spec);
    options.push(...found.options);
    unknownOption ||= found.unknown;
    if (found.split !== null) return { inner: [], options, split: found.split, dirs: [], unknownOption };
    if (namesUser(found.options, spec)) return { inner: rest.slice(found.index), options, split: null, dirs: [], unknownOption };
    rest = rest.slice(found.index + 1);
  }
  return { inner: [], options, split: null, dirs: [], unknownOption };
}

export function unwrapWords(name, words) {
  if (canonicalWrapper(name) === "env") return unwrapEnv(words);
  const args = words.slice(1);
  if (name === "launchctl") return { inner: args[0]?.value === "asuser" ? args.slice(2) : [], options: [], split: null, dirs: [], unknownOption: false };
  const spec = SPECS[name];
  if (spec.userFirst === true) return unwrapUserFirst(spec, args);
  const { index, options, split, dirs, unknown } = scan(args, spec);
  let inner = args.slice(index);
  if (spec.operands !== undefined && !options.some((option) => spec.operandsUnless?.test(option))) inner = inner.slice(spec.operands);
  if (split === null && spec.textAfterOperand?.includes(inner[0]?.value) && inner[1] !== undefined) return { inner: inner.slice(2), options, split: asSplit(inner[1], inner[1].value), dirs, unknownOption: unknown };
  if (name === "command" && options.some((option) => /^-[a-zA-Z]*[vV]/.test(option))) inner = [];
  return { inner, options, split, dirs, unknownOption: unknown };
}
