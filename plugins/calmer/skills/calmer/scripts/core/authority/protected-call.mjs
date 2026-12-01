import { groupingForms } from "./grouping.mjs";
import { askHit } from "./protected-reasons.mjs";
import { matchIds } from "./protected-segment.mjs";
import { hasVerb, isReader, matchedEntries } from "./protected-view.mjs";
import { writeTargets } from "./protected-write.mjs";

const FOLDER_VERBS = new Set(["cd", "pushd"]);
const BUILT_NAMES = new Set(["variable", "substitution"]);

export function groupsOutsideHeredocs(call) {
  if (call.heredocs.length === 0) return call.grouped;
  const chars = [...call.blanked];
  for (const heredoc of call.heredocs) {
    const stop = heredoc.closed ? call.text.indexOf(heredoc.delimiter, heredoc.to) + heredoc.delimiter.length : chars.length;
    for (let at = Math.max(heredoc.from - 1, 0); at < stop && at < chars.length; at += 1) chars[at] = " ";
  }
  return groupingForms(chars.join(""), call.segments).length > 0;
}

function buildsAPath(view) {
  for (const [word, list] of view.entries) {
    if (word.flags?.glob || word.flags?.backtick) return true;
    if (list.some((entry) => entry.target.kind === "unresolved" && BUILT_NAMES.has(entry.target.why))) return true;
  }
  return false;
}

const movesOrBuilds = (view) => FOLDER_VERBS.has(view.eff.name) || buildsAPath(view);

export function groupedHits(views, call, unit, readers) {
  if (!groupsOutsideHeredocs(call)) return [];
  const hits = [];
  if (views.some((view) => writeTargets(view).writes) && views.some(movesOrBuilds)) hits.push(askHit("protected-grouped", unit.id));
  const runners = views.filter((view) => hasVerb(view) && !isReader(view, readers));
  const holders = views.filter((view) => matchedEntries(view).length > 0);
  if (runners.some((runner) => holders.some((holder) => holder !== runner))) {
    hits.push(askHit("protected-grouped", unit.id, holders.flatMap(matchedEntries).flatMap((entry) => matchIds(entry.matches))));
  }
  return hits;
}
