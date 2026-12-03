import { YamlError, sequenceEntries } from "./yaml-subset.mjs";

const isText = (value) => typeof value === "string" && value !== "";
const isMapping = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const textsOf = (value) => (Array.isArray(value) ? value.filter(isText) : []);

function rawRule(item) {
  if (!isMapping(item) || !isText(item.id) || !isText(item.pattern)) return undefined;
  const raw = { id: item.id, regex: item.pattern };
  const examples = textsOf(item.examples);
  if (examples.length > 0) raw.examples = examples;
  if (typeof item.min_entropy === "number" && item.min_entropy > 0) raw.entropy = item.min_entropy;
  const keywords = textsOf(item.keywords);
  if (keywords.length > 0) raw.keywords = keywords;
  if (item.noisy === true) raw.heuristic = true;
  return raw;
}

export function readYamlRules(text, path) {
  let entries;
  try {
    entries = sequenceEntries(text, "rules");
  } catch (error) {
    if (error instanceof YamlError) throw new Error(`${path}: not a rules file (${error.message})`);
    throw error;
  }
  return entries.flatMap((entry) => {
    const raw = entry.error ? undefined : rawRule(entry.value);
    return raw ? [raw] : [];
  });
}
