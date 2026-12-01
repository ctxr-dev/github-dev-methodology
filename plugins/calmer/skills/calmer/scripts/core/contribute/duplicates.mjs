export const MAX_HITS = 5;
const TERM_CAP = 200;
const SEARCH_KINDS = Object.freeze(["issue", "pull"]);

const firstLineOf = (text) => String(text ?? "").split("\n").map((line) => line.trim()).find((line) => line !== "") ?? "";

export function searchTerms({ bundle, driftId = null }) {
  const found = [driftId, bundle?.failing?.command, firstLineOf(bundle?.failing?.output)]
    .filter((term) => typeof term === "string" && term.trim() !== "")
    .map((term) => term.trim().slice(0, TERM_CAP));
  return [...new Set(found)];
}

const reasonOf = (error) => (error instanceof Error ? error.message : String(error));

export async function findDuplicates({ upstream, terms, distinct = [], history = null }) {
  if (terms.length === 0) return { ok: false, reason: "there are no words to search for: give the command and the first error line in the text file" };
  const found = [];
  try {
    for (const kind of SEARCH_KINDS) found.push(...(await upstream.search({ kind, terms })));
    if (history !== null) found.push(...(await history.search(terms)));
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
  const skipped = new Set(distinct);
  const hits = found.filter((hit) => !(Number.isInteger(hit.number) && skipped.has(hit.number))).slice(0, MAX_HITS);
  return { ok: true, hits };
}
