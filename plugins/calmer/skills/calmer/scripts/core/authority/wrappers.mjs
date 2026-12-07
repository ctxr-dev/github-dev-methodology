const SPECS = {
  env: { values: "uCSP", longValues: ["unset", "chdir", "split-string", "argv0", "block-signal", "default-signal", "ignore-signal"], numeric: false, dirShort: "C", dirLong: ["chdir"], splitShort: "S", splitLong: ["split-string"] },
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
};

export const WRAPPERS = new Set([...Object.keys(SPECS), "eval", "launchctl"]);

const asSplit = (word, text) => ({ text, dynamic: word.expands || word.quotedVariable });

function readLong(args, i, spec, found) {
  const word = args[i];
  const text = word.value;
  const attached = text.includes("=");
  const name = text.slice(2).split("=")[0];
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
    if (!text.startsWith("-") || text === "-") break;
    found.options.push(text);
    if (text.startsWith("--")) i += readLong(args, i, spec, found);
    else if (spec.numeric && /^-\d+$/.test(text)) i += 1;
    else i += readShortCluster(args, i, spec, found);
  }
  return { index: Math.min(i, args.length), ...found };
}

export function unwrapWords(name, words) {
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
