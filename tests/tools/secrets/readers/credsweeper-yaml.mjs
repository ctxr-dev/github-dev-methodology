import { YamlError, sequenceEntries } from "./yaml-subset.mjs";

const REGEX_TYPES = new Set(["pattern", "pem_key"]);

const isText = (value) => typeof value === "string" && value !== "";

function rawRules(item) {
  if (item === null || typeof item !== "object" || !isText(item.name) || !REGEX_TYPES.has(item.type) || !Array.isArray(item.values)) return [];
  const keywords = Array.isArray(item.required_substrings) ? item.required_substrings.filter(isText) : [];
  return item.values.filter(isText).map((regex, index) => {
    const raw = { id: index === 0 ? item.name : `${item.name}-${index + 1}`, regex };
    if (keywords.length > 0) raw.keywords = keywords;
    if (item.use_ml === true) raw.heuristic = true;
    return raw;
  });
}

export function read(text, path) {
  let entries;
  try {
    entries = sequenceEntries(text);
  } catch (error) {
    if (error instanceof YamlError) throw new Error(`${path}: not a credsweeper rule sequence (${error.message})`);
    throw error;
  }
  return entries.flatMap((entry) => (entry.error ? [] : rawRules(entry.value)));
}
