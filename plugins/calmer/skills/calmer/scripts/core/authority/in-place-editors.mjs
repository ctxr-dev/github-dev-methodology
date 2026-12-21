const OPTIONS_WITH_ARGUMENT = new Map([
  ["sed", "efl"],
  ["gsed", "efl"],
  ["perl", "eEMmIxFCdDV"],
  ["ruby", "eEIrCxFKTW"],
]);
const LONG_OPTION_EDITORS = new Set(["sed", "gsed"]);
const AWKS = new Set(["awk", "gawk"]);

function clusterEditsInPlace(value, optionsWithArgument) {
  for (const letter of value.slice(1)) {
    if (letter === "i") return true;
    if (optionsWithArgument.includes(letter)) return false;
  }
  return false;
}

const longEditsInPlace = (value) => value.length > 2 && "--in-place".startsWith(value.split("=", 1)[0]);

const awkEditsInPlace = (values) => values.some((value, at) => /^(?:-i|--include=)inplace$/.test(value) || (/^(?:-i|--include)$/.test(value) && values[at + 1] === "inplace"));

function editsInPlace(name, values) {
  if (AWKS.has(name)) return awkEditsInPlace(values);
  const optionsWithArgument = OPTIONS_WITH_ARGUMENT.get(name);
  if (optionsWithArgument === undefined) return false;
  return values.some((value) => (value.startsWith("--") ? LONG_OPTION_EDITORS.has(name) && longEditsInPlace(value) : value.length > 1 && value.startsWith("-") && clusterEditsInPlace(value, optionsWithArgument)));
}

export function inPlaceOperands(name, words) {
  const values = words.map((word) => word.value);
  return editsInPlace(name, values) ? values.filter((value) => !value.startsWith("-")) : [];
}
