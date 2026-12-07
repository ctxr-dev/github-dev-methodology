const MESSAGE_SHORTS = new Set(["m", "b", "t", "F"]);
const MESSAGE_LONGS = new Set(["message", "body", "title", "body-file"]);
const UNKNOWN = Object.freeze({ names: [], option: null, exact: false, ambiguous: false, known: false, kind: "none" });

const kindOf = (entry) => (entry.negated ? "none" : entry.option.value);
const isFlagText = (text) => text.length > 1 && text[0] === "-";
const isMessage = (option) => option !== null && (MESSAGE_SHORTS.has(option.short) || MESSAGE_LONGS.has(option.long));

export function resolveLong(command, base, style) {
  if (command === null || base === "") return UNKNOWN;
  const exact = command.byName.get(base);
  if (exact !== undefined) return { names: [exact.name], option: exact.option, exact: true, ambiguous: false, known: true, kind: kindOf(exact) };
  if (style !== "git") return UNKNOWN;
  const found = command.names.filter((entry) => entry.name.startsWith(base));
  if (found.length === 0) return UNKNOWN;
  const names = [...new Set(found.map((entry) => entry.name))];
  const kinds = new Set(found.map(kindOf));
  const options = new Set(found.map((entry) => entry.option));
  return { names, option: options.size === 1 ? found[0].option : null, exact: false, ambiguous: names.length > 1, known: true, kind: kinds.size === 1 ? [...kinds][0] : "none" };
}

function withValue(base, { value, valueWord, inline, valueFrom }) {
  const taken = value !== null;
  const carrier = valueWord ?? base.word;
  const data = taken && isMessage(base.option) && !carrier.holdsLive && valueFrom !== null;
  const span = data ? { from: valueFrom, to: carrier.end } : null;
  return { ...base, value, valueWord, inline, data, span };
}

function longValue(words, i, resolved, text, eq) {
  const word = words[i];
  if (eq >= 0) return { value: text.slice(eq + 1), valueWord: null, inline: true, valueFrom: word.raw.startsWith(text.slice(0, eq + 1)) ? word.start + eq + 1 : null };
  if (resolved.kind === "required" && i + 1 < words.length) return { value: words[i + 1].value, valueWord: words[i + 1], inline: false, valueFrom: words[i + 1].start };
  return { value: null, valueWord: null, inline: false, valueFrom: null };
}

function readLong(words, i, command, style) {
  const word = words[i];
  const text = word.value;
  const eq = text.indexOf("=");
  const base = text.slice(2, eq < 0 ? text.length : eq);
  const resolved = resolveLong(command, base, style);
  const shape = { word, raw: text, form: "long", base, letter: null, cluster: null, position: 0, ...resolved };
  const taken = longValue(words, i, resolved, text, eq);
  return { options: [withValue(shape, taken)], valueWord: taken.valueWord };
}

function clusterValue(words, i, text, j, kind, style) {
  const word = words[i];
  const rest = text.slice(j + 1);
  if (rest !== "") {
    const drop = style === "gh" && rest[0] === "=" && rest.length > 1 ? 1 : 0;
    const prefix = text.slice(0, j + 1 + drop);
    return { value: rest.slice(drop), valueWord: null, inline: true, valueFrom: word.raw.startsWith(prefix) ? word.start + prefix.length : null };
  }
  if (kind === "required" && i + 1 < words.length) return { value: words[i + 1].value, valueWord: words[i + 1], inline: false, valueFrom: words[i + 1].start };
  return { value: null, valueWord: null, inline: false, valueFrom: null };
}

function letterKind(declared, style, following) {
  if (style === "gh" && declared === "optional") return following === "=" ? "optional" : "none";
  return declared;
}

function readCluster(words, i, command, style) {
  const word = words[i];
  const text = word.value;
  const found = [];
  for (let j = 1; j < text.length; j += 1) {
    const letter = text[j];
    const option = command?.shorts.get(letter) ?? null;
    const kind = letterKind(option?.value ?? "none", style, text[j + 1]);
    const shape = { word, raw: text, form: "short", base: letter, letter, cluster: text, position: j - 1, names: option?.long ? [option.long] : [], option, exact: option !== null, ambiguous: false, known: option !== null, kind };
    if (kind === "none") {
      found.push(withValue(shape, { value: null, valueWord: null, inline: false, valueFrom: null }));
      continue;
    }
    const taken = clusterValue(words, i, text, j, kind, style);
    found.push(withValue(shape, taken));
    return { options: found, valueWord: taken.valueWord };
  }
  return { options: found, valueWord: null };
}

export function readOptions(words, command, style) {
  const options = [];
  const operands = [];
  const values = [];
  let terminator = null;
  for (let i = 0; i < words.length; i += 1) {
    const text = words[i].value;
    if (terminator !== null || !isFlagText(text)) {
      operands.push(words[i]);
    } else if (text === "--") {
      terminator = i;
    } else {
      const read = text.startsWith("--") ? readLong(words, i, command, style) : readCluster(words, i, command, style);
      options.push(...read.options);
      if (read.valueWord !== null) {
        values.push(read.valueWord);
        i += 1;
      }
    }
  }
  return { options, operands, values, terminator };
}

export const optionsNamed = (options, ...names) => options.filter((option) => option.names.some((name) => names.includes(name)));
export const hasOption = (options, ...names) => optionsNamed(options, ...names).length > 0;
export const dataSpans = (options) => options.filter((option) => option.data).map((option) => option.span);
