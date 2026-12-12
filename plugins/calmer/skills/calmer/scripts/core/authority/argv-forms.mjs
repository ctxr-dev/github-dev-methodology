export function parseArgv(words, { valueOptions = [], longName = (name) => name } = {}) {
  const takesValue = new Set(valueOptions);
  const options = [];
  const operands = [];
  let rest = false;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (rest || word === "-" || !word.startsWith("-")) {
      operands.push(word);
    } else if (word === "--") {
      rest = true;
    } else if (word.startsWith("--")) {
      const eq = word.indexOf("=");
      const name = longName(eq < 0 ? word.slice(2) : word.slice(2, eq));
      if (eq >= 0) options.push({ name, value: word.slice(eq + 1) });
      else if (takesValue.has(name)) {
        options.push({ name, value: words[i + 1] ?? null });
        i += 1;
      } else options.push({ name, value: null });
    } else {
      const letters = word.slice(1);
      for (let k = 0; k < letters.length; k += 1) {
        const letter = letters[k];
        if (!takesValue.has(letter)) {
          options.push({ name: letter, value: null });
          continue;
        }
        const stuck = letters.slice(k + 1);
        if (stuck !== "") options.push({ name: letter, value: stuck });
        else {
          options.push({ name: letter, value: words[i + 1] ?? null });
          i += 1;
        }
        break;
      }
    }
  }
  return { options, operands };
}

export const hasOption = (parsed, ...names) => parsed.options.some((option) => names.includes(option.name));
