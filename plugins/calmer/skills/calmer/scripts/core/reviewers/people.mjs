export const KINDS = Object.freeze(["human", "team", "bot"]);
export const WHEN_WORDS = Object.freeze(["always", "fallback"]);
export const NO_ID_STEP = "run calmer init and add the reviewer again, which stores its id";

const TEAM = /^[^\s/]+\/[^\s/]+$/;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const filled = (value) => typeof value === "string" && value.trim() !== "";

function whoProblem(name, entry) {
  if (!filled(entry.who)) return `reviewer "${name}" needs a name in who`;
  if (entry.kind === "team" && !TEAM.test(entry.who)) return `team reviewer "${name}" must be written org/team`;
  if (entry.kind === "bot" && !entry.who.endsWith("[bot]")) return `bot reviewer "${name}" must be written with [bot] at the end`;
  if (entry.kind === "human" && /[/\s]|\[bot\]$/.test(entry.who)) return `person reviewer "${name}" must be a plain login`;
  return null;
}

function whenProblem(name, when) {
  if (WHEN_WORDS.includes(when)) return null;
  const paths = isObject(when) && Object.keys(when).length === 1 ? when.paths : undefined;
  if (Array.isArray(paths) && paths.length > 0 && paths.every(filled)) return null;
  return `reviewer "${name}" has a when that is not always, fallback or { paths: [globs] }`;
}

export function entryProblems(name, entry, allowedRules = []) {
  if (!isObject(entry)) return [`reviewer "${name}" must be an object`];
  const problems = [];
  if (!KINDS.includes(entry.kind)) problems.push(`reviewer "${name}" has the kind ${JSON.stringify(entry.kind)}, which is not one of ${KINDS.join(", ")}`);
  else problems.push(...[whoProblem(name, entry)].filter(Boolean));
  problems.push(...[whenProblem(name, entry.when)].filter(Boolean));
  if (entry.id !== undefined && entry.id !== null && typeof entry.id !== "string") problems.push(`reviewer "${name}" has an id that is not text`);
  const rules = entry.rules ?? {};
  if (!isObject(rules)) problems.push(`reviewer "${name}" has rules that are not an object`);
  else for (const rule of Object.keys(rules)) if (!allowedRules.includes(rule)) problems.push(`the rule "${rule}" of reviewer "${name}" cannot be set per reviewer`);
  return problems;
}

export function readReviewers(map, { allowedRules = [] } = {}) {
  const entries = [];
  const problems = [];
  for (const [name, entry] of Object.entries(map ?? {})) {
    if (entry === null) continue;
    const found = entryProblems(name, entry, allowedRules);
    if (found.length > 0) problems.push(...found);
    else entries.push(Object.freeze({ name, kind: entry.kind, who: entry.who, id: filled(entry.id) ? entry.id : null, when: entry.when, rules: entry.rules ?? {}, available: filled(entry.id) }));
  }
  return { entries: Object.freeze(entries), problems };
}

export const noIdLine = (name) => `reviewer "${name}" has no id, so it is unavailable: ${NO_ID_STEP}`;

const PERSON_KINDS = Object.freeze({ human: ["human"], bot: ["bot", "app"] });

export const matchPerson = (entry, person) => entry.available && entry.kind !== "team" && entry.id === person?.id && (PERSON_KINDS[entry.kind] ?? []).includes(person.kind);

export const matchTeam = (entry, team) => entry.available && entry.kind === "team" && entry.id === team?.id;
