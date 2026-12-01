const REMOVERS = new Set(["rm", "rmdir", "unlink", "trash"]);
const OWNERS = new Set(["chmod", "chown"]);
const WRITERS = new Set(["cp", "ln", "truncate", "tee", "dd", "install", "rsync"]);
const TARGETED = new Set(["mv", "cp", "ln", "install"]);
const FIND_WRITES = new Set(["-delete", "-exec", "-execdir", "-ok", "-okdir"]);
const SED_STOPS = "efl";
const PERL_STOPS = "MmIxCdDVeEF";
const FIND_FLAGS = /^-([HLPEXdsx]|O\d)$/;

const NONE = Object.freeze({ writes: false, judged: [] });

const operandItem = (word, whole, removes = false) => ({ word, whole, removes, operand: true });
const optionItem = (word) => ({ word, whole: false, removes: false, operand: false });

function folderOption(text) {
  if (text.startsWith("--")) return text === "--target-directory" ? "next" : text.startsWith("--target-directory=") ? "inline" : null;
  const at = text.indexOf("t", 1);
  if (at < 0) return null;
  return at === text.length - 1 ? "next" : "inline";
}

function split(words, targeted) {
  const items = words.slice(1);
  const operands = [];
  const options = [];
  let folder = null;
  let hasFolder = false;
  let ended = false;
  for (let i = 0; i < items.length; i += 1) {
    const text = items[i].value;
    if (ended || !text.startsWith("-") || text === "-") operands.push(items[i]);
    else if (text === "--") ended = true;
    else {
      options.push(items[i]);
      const kind = targeted ? folderOption(text) : null;
      hasFolder = hasFolder || kind !== null;
      if (kind === "next" && items[i + 1] !== undefined) {
        folder = items[i + 1];
        i += 1;
      }
    }
  }
  return { operands: operands.filter((word) => word !== folder), options, folder, hasFolder };
}

function inPlace(value, stops) {
  if (value.startsWith("--")) return value === "--in-place" || value.startsWith("--in-place=");
  if (!value.startsWith("-")) return false;
  for (const letter of value.slice(1)) {
    if (letter === "i") return true;
    if (stops.includes(letter)) return false;
  }
  return false;
}

const isRecursive = (options) => options.some((word) => word.value === "--recursive" || /^-[A-Za-z]*R/.test(word.value));

function findStarts(words) {
  const starts = [];
  let i = 1;
  while (i < words.length) {
    const text = words[i].value;
    if (FIND_FLAGS.test(text)) i += 1;
    else if (text === "-D") i += 2;
    else if (text === "-f") {
      if (words[i + 1] !== undefined) starts.push(words[i + 1]);
      i += 2;
    } else break;
  }
  while (i < words.length && !/^(-|\(|!|,)/.test(words[i].value)) {
    starts.push(words[i]);
    i += 1;
  }
  return starts;
}

function movement(words) {
  const { operands, options, folder, hasFolder } = split(words, true);
  const sources = hasFolder ? operands : operands.slice(0, -1);
  const destination = hasFolder ? [] : operands.slice(-1);
  const judged = [...sources.map((word) => operandItem(word, true, true)), ...destination.map((word) => operandItem(word, false))];
  if (folder !== null) judged.push(operandItem(folder, false));
  return { writes: true, judged: [...judged, ...options.map(optionItem)] };
}

function change(words, whole, targeted, removes = false) {
  const { operands, options, folder } = split(words, targeted);
  const judged = operands.map((word) => operandItem(word, whole(options), removes));
  if (folder !== null) judged.push(operandItem(folder, false));
  return { writes: true, judged: [...judged, ...options.map(optionItem)] };
}

function operandsOf(eff) {
  const { name, words } = eff;
  if (name === null) return NONE;
  if (name === "mv") return movement(words);
  if (REMOVERS.has(name)) return change(words, () => true, false, true);
  if (OWNERS.has(name)) return change(words, isRecursive, false);
  if (WRITERS.has(name)) return change(words, () => false, TARGETED.has(name));
  const options = words.slice(1).filter((word) => word.value.startsWith("-"));
  if (name === "sed" && options.some((word) => inPlace(word.value, SED_STOPS))) return change(words, () => false, false);
  if (name === "perl" && options.some((word) => inPlace(word.value, PERL_STOPS))) return change(words, () => false, false);
  if (name === "find" && words.some((word) => FIND_WRITES.has(word.value))) return { writes: true, judged: findStarts(words).map((word) => operandItem(word, true)) };
  return NONE;
}

export function writeTargets(view) {
  const found = operandsOf(view.eff);
  const outputs = view.redirects.outputs.map((word) => operandItem(word, false));
  return { writes: found.writes || outputs.length > 0, judged: [...found.judged, ...outputs] };
}
