const SHELL_NAMES = new Set(["sh", "bash", "zsh", "dash", "ash", "ksh", "mksh", "fish", "csh", "tcsh"]);

const INTERPRETERS = [
  { kind: "node", match: /^node(js)?$/, evalShort: "ep", evalLong: ["eval", "print"], valueShort: "rC", valueLong: ["require", "import", "loader", "experimental-loader", "conditions", "env-file", "env-file-if-exists", "input-type", "title", "disable-warning"], moduleShort: "" },
  { kind: "python", match: /^python[0-9.]*$/, evalShort: "c", evalLong: [], valueShort: "WXQ", valueLong: [], moduleShort: "m" },
  { kind: "ruby", match: /^ruby[0-9.]*$/, evalShort: "e", evalLong: [], valueShort: "rIECF", valueLong: [], moduleShort: "" },
  { kind: "perl", match: /^perl[0-9.]*$/, evalShort: "eE", evalLong: [], valueShort: "I", valueLong: [], moduleShort: "" },
];

export const CALMER_SCRIPT = "calmer.mjs";
export const isShellName = (name) => SHELL_NAMES.has(name);
export const SHELL_TEXT_VIA = new RegExp(`^(${[...SHELL_NAMES].join("|")}) -c$`);
export const interpreterSpec = (name) => INTERPRETERS.find((spec) => spec.match.test(name)) ?? null;

const textOf = (word, text, inline) => ({ word, text, inline });

function readEvalLong(args, i, text, eq) {
  if (eq >= 0) return { value: textOf(args[i], text.slice(eq + 1), true), skip: 0 };
  return args[i + 1] === undefined ? { value: null, skip: 0 } : { value: textOf(args[i + 1], args[i + 1].value, false), skip: 1 };
}

function readCluster(args, i, spec, out) {
  const text = args[i].value;
  for (let j = 1; j < text.length; j += 1) {
    const letter = text[j];
    const attached = text.slice(j + 1);
    const takes = spec.evalShort.includes(letter) || spec.valueShort.includes(letter) || spec.moduleShort.includes(letter);
    if (!takes) {
      out.flags.push(`-${letter}`);
      continue;
    }
    const value = attached !== "" ? textOf(args[i], attached, true) : args[i + 1] === undefined ? null : textOf(args[i + 1], args[i + 1].value, false);
    if (spec.evalShort.includes(letter)) {
      out.evalFlag = `-${letter}`;
      out.evalText = value;
    } else if (spec.moduleShort.includes(letter)) out.module = value;
    return attached !== "" || value === null ? 0 : 1;
  }
  return 0;
}

export function readInterpreter(name, args) {
  const spec = interpreterSpec(name);
  if (spec === null) return null;
  const out = { kind: spec.kind, flags: [], evalFlag: null, evalText: null, module: null, script: null, stdin: false, testRunner: false, rest: [] };
  for (let i = 0; i < args.length; i += 1) {
    const text = args[i].value;
    if (text === "--") {
      if (out.evalText === null && out.module === null && args[i + 1] !== undefined) out.script = args[i + 1];
      out.rest = args.slice(i + 2);
      break;
    }
    if (text === "-") {
      out.stdin = true;
      out.rest = args.slice(i + 1);
      break;
    }
    if (text.startsWith("--")) {
      const eq = text.indexOf("=");
      const long = text.slice(2, eq < 0 ? undefined : eq);
      if (spec.evalLong.includes(long)) {
        const read = readEvalLong(args, i, text, eq);
        out.evalFlag = `--${long}`;
        out.evalText = read.value;
        i += read.skip;
      } else if (spec.valueLong.includes(long) && eq < 0) i += 1;
      else if (long === "test") out.testRunner = true;
      else out.flags.push(`--${long}`);
    } else if (text.startsWith("-") && text.length > 1) {
      i += readCluster(args, i, spec, out);
    } else {
      if (out.evalText === null && out.module === null && !out.testRunner) out.script = args[i];
      out.rest = args.slice(i + 1);
      break;
    }
  }
  out.stdin = out.stdin || (out.script === null && out.evalText === null && out.module === null && !out.testRunner && args.every((word) => word.value.startsWith("-")));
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
