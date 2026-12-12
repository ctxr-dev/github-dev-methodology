const SHELL_NAMES = new Set(["sh", "bash", "zsh", "dash", "ash", "ksh", "mksh", "fish", "csh", "tcsh"]);

const DEFAULTS = { evalShort: "", evalLong: [], valueShort: "", valueLong: [], moduleShort: "", scriptShort: "", scriptLong: [], operandText: false, commands: new Map(), runNeedsScriptName: false };
const SCRIPT_NAME = /\.[cm]?[jt]sx?$|\//;
const subcommands = (kind, names) => names.map((name) => [name, kind]);
const BUN_COMMANDS = new Map([...subcommands("run", ["run"]), ...subcommands("eval", ["exec"]), ...subcommands("skip", ["test", "install", "i", "add", "a", "remove", "rm", "update", "upgrade", "link", "unlink", "build", "create", "c", "init", "pm", "outdated", "publish", "patch", "audit", "info", "why", "repl", "x", "feedback", "completions", "pack"])]);
const DENO_COMMANDS = new Map([...subcommands("run", ["run", "serve"]), ...subcommands("eval", ["eval"]), ...subcommands("skip", ["test", "task", "repl", "install", "add", "remove", "bench", "compile", "fmt", "lint", "check", "cache", "info", "doc", "init", "lsp", "publish", "upgrade", "jupyter", "types", "uninstall", "completions", "bundle", "coverage", "clean", "outdated", "vendor", "help", "approve-scripts"])]);

export const INTERPRETER_TABLE = [
  { kind: "node", match: /^node(js)?$/, evalShort: "ep", evalLong: ["eval", "print"], valueShort: "rC", valueLong: ["require", "import", "loader", "experimental-loader", "conditions", "env-file", "env-file-if-exists", "input-type", "title", "disable-warning"] },
  { kind: "python", match: /^python[0-9.]*$/, evalShort: "c", valueShort: "WXQ", moduleShort: "m" },
  { kind: "ruby", match: /^ruby[0-9.]*$/, evalShort: "e", valueShort: "rIECF" },
  { kind: "perl", match: /^perl[0-9.]*$/, evalShort: "eE", valueShort: "I" },
  { kind: "bun", match: /^bun$/, evalShort: "ep", evalLong: ["eval", "print"], valueShort: "cr", valueLong: ["config", "preload", "require", "import", "cwd", "env-file", "port", "tsconfig-override", "define", "loader", "conditions", "title", "install", "jsx-factory", "jsx-fragment", "jsx-import-source", "bunfig", "filter"], commands: BUN_COMMANDS, runNeedsScriptName: true },
  { kind: "deno", match: /^deno$/, evalLong: ["eval"], valueShort: "cL", valueLong: ["config", "import-map", "lock", "cert", "location", "seed", "tsconfig", "ext"], commands: DENO_COMMANDS },
  { kind: "php", match: /^php[0-9.]*$/, evalShort: "rRBE", valueShort: "cdztS", scriptShort: "fF" },
  { kind: "awk", match: /^[gmn]?awk$/, evalShort: "e", evalLong: ["source"], valueShort: "vFilW", valueLong: ["assign", "field-separator", "include", "load"], scriptShort: "fE", scriptLong: ["file", "exec"], operandText: true },
  { kind: "sed", match: /^g?sed$/, evalShort: "e", evalLong: ["expression"], valueShort: "l", valueLong: ["line-length"], scriptShort: "f", scriptLong: ["file"], operandText: true },
  { kind: "osascript", match: /^osascript$/, evalShort: "e", valueShort: "ls" },
  { kind: "rscript", match: /^rscript$/, evalShort: "e", valueShort: "g" },
  { kind: "lua", match: /^lua(jit)?[0-9.-]*$/, evalShort: "e", valueShort: "l" },
  { kind: "tclsh", match: /^tclsh[0-9.]*$/ },
].map((spec) => ({ ...DEFAULTS, ...spec }));

export const CALMER_SCRIPT = "calmer.mjs";
export const isShellName = (name) => SHELL_NAMES.has(name);
export const holdsProgramText = (unit) => unit.kind === "interpreter-text" || (unit.kind === "script-text" && unit.flavor === "interpreter");
export const SHELL_TEXT_VIA = new RegExp(`^((${[...SHELL_NAMES].join("|")}|pwsh|powershell) -c|cmd /c|iex|Start-Process|script block)$`);
export const interpreterSpec = (name) => INTERPRETER_TABLE.find((spec) => spec.match.test(name)) ?? null;

const textOf = (word, text, inline) => ({ word, text, inline });
const wordOf = (word, value) => ({ ...word, value, raw: value });

function addEval(out, flag, value) {
  if (value === null) return;
  if (out.evalText === null) {
    out.evalFlag = flag;
    out.evalText = value;
  } else out.evalText = { ...out.evalText, text: `${out.evalText.text}\n${value.text}` };
}

function readEvalLong(args, i, text, eq) {
  if (eq >= 0) return { value: textOf(args[i], text.slice(eq + 1), true), skip: 0 };
  return args[i + 1] === undefined ? { value: null, skip: 0 } : { value: textOf(args[i + 1], args[i + 1].value, false), skip: 1 };
}

function readLong(spec, args, i, out) {
  const text = args[i].value;
  const eq = text.indexOf("=");
  const long = text.slice(2, eq < 0 ? undefined : eq);
  if (spec.evalLong.includes(long)) {
    const read = readEvalLong(args, i, text, eq);
    addEval(out, `--${long}`, read.value);
    return read.skip;
  }
  if (spec.scriptLong.includes(long)) {
    if (eq >= 0) out.flagScripts.push(wordOf(args[i], text.slice(eq + 1)));
    else if (args[i + 1] !== undefined) out.flagScripts.push(args[i + 1]);
    return eq >= 0 || args[i + 1] === undefined ? 0 : 1;
  }
  if (spec.valueLong.includes(long) && eq < 0) return 1;
  if (long === "test") out.testRunner = true;
  else out.flags.push(`--${long}`);
  return 0;
}

function readCluster(args, i, spec, out) {
  const text = args[i].value;
  for (let j = 1; j < text.length; j += 1) {
    const letter = text[j];
    const attached = text.slice(j + 1);
    const takes = [spec.evalShort, spec.valueShort, spec.moduleShort, spec.scriptShort].some((letters) => letters.includes(letter));
    if (!takes) {
      out.flags.push(`-${letter}`);
      continue;
    }
    const value = attached !== "" ? textOf(args[i], attached, true) : args[i + 1] === undefined ? null : textOf(args[i + 1], args[i + 1].value, false);
    if (spec.evalShort.includes(letter)) addEval(out, `-${letter}`, value);
    else if (spec.moduleShort.includes(letter)) out.module = value;
    else if (spec.scriptShort.includes(letter) && value !== null) out.flagScripts.push(value.inline ? wordOf(args[i], value.text) : value.word);
    return attached !== "" || value === null ? 0 : 1;
  }
  return 0;
}

function readOperand(spec, out, args, i) {
  const word = args[i];
  const named = spec.commands.get(word.value);
  const stop = () => {
    out.rest = args.slice(i + 1);
    return "stop";
  };
  if (out.phase === "eval") addEval(out, "eval", textOf(word, word.value, false));
  else if (out.phase === "run") {
    if (spec.runNeedsScriptName && !SCRIPT_NAME.test(word.value)) out.module = word;
    else out.script = word;
  } else if (out.flagScripts.length === 0 && (out.evalText !== null || out.module !== null || out.testRunner)) return null;
  else if (out.flagScripts.length > 0) return stop();
  else if (named === "skip") out.module = word;
  else if (named !== undefined) {
    out.phase = named;
    return "next";
  } else if (spec.operandText) addEval(out, "program", textOf(word, word.value, false));
  else return null;
  return stop();
}

export function readInterpreter(name, args) {
  const spec = interpreterSpec(name);
  if (spec === null) return null;
  const out = { kind: spec.kind, flags: [], evalFlag: null, evalText: null, module: null, script: null, flagScripts: [], scripts: [], phase: null, stdin: false, testRunner: false, rest: [] };
  for (let i = 0; i < args.length; i += 1) {
    const text = args[i].value;
    if (text === "--") {
      if (spec.operandText && out.evalText === null && out.flagScripts.length === 0 && args[i + 1] !== undefined) addEval(out, "program", textOf(args[i + 1], args[i + 1].value, false));
      else if (out.evalText === null && out.module === null && out.flagScripts.length === 0 && args[i + 1] !== undefined) out.script = args[i + 1];
      out.rest = args.slice(i + 2);
      break;
    }
    if (text === "-") {
      out.stdin = true;
      out.rest = args.slice(i + 1);
      break;
    }
    if (text.startsWith("--")) {
      i += readLong(spec, args, i, out);
    } else if (text.startsWith("-") && text.length > 1) {
      i += readCluster(args, i, spec, out);
    } else {
      const handled = readOperand(spec, out, args, i);
      if (handled === "next") continue;
      if (handled === "stop") break;
      if (out.evalText === null && out.module === null && !out.testRunner) out.script = args[i];
      out.rest = args.slice(i + 1);
      break;
    }
  }
  out.scripts = out.script === null ? out.flagScripts : [out.script, ...out.flagScripts];
  out.stdin = out.stdin || (out.script === null && out.flagScripts.length === 0 && out.evalText === null && out.module === null && !out.testRunner && args.every((word) => word.value.startsWith("-")));
  return out;
}

function shellLetters(args, i, out) {
  const text = args[i].value;
  let skip = 0;
  for (let j = 1; j < text.length; j += 1) {
    const letter = text[j];
    if (letter === "c") out.command = true;
    else if (letter === "s") out.stdin = true;
    else if ((letter === "o" || letter === "O") && j === text.length - 1) skip = 1;
    out.flags.push(`${text[0]}${letter}`);
  }
  return skip;
}

export function readShell(args) {
  const out = { kind: "shell", flags: [], command: false, stdin: false, script: null, text: null, rest: [] };
  let i = 0;
  for (; i < args.length; i += 1) {
    const text = args[i].value;
    if (text === "--") {
      i += 1;
      break;
    }
    if (text === "-") {
      out.stdin = true;
      i += 1;
      break;
    }
    if (text.startsWith("--")) {
      out.flags.push(text);
      if (text === "--rcfile" || text === "--init-file") i += 1;
    } else if (/^[-+][^-]/.test(text)) i += shellLetters(args, i, out);
    else break;
  }
  const operands = args.slice(i);
  if (out.command) {
    out.text = operands[0] ?? null;
    out.rest = operands.slice(1);
  } else if (!out.stdin && operands.length > 0) {
    out.script = operands[0];
    out.rest = operands.slice(1);
  } else {
    out.stdin = true;
    out.rest = operands;
  }
  return out;
}
