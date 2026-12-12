import { matchesGlob } from "./glob.mjs";
import { matchPerson, matchTeam, noIdLine } from "./people.mjs";
import { waitingOf } from "./waiting.mjs";

export const NATIVE_ONLY = "native only";
export const DRAFT_NOTE = "this pull request is a draft, so nobody is requested";
export const DRAFT_WARNING = "this pull request is still a draft and review is asked early";

const sameId = (left, right) => left?.id !== undefined && left.id === right?.id;
const isHuman = (person) => person?.kind === "human";
const withoutRepeats = (entries) => entries.filter((entry, at) => entries.findIndex((other) => other.id === entry.id && other.kind === entry.kind) === at);

function sightings(snapshot) {
  const review = snapshot.review ?? {};
  const asked = review.asked ?? [];
  const people = [...snapshot.requested.map((row) => row.who), ...asked.filter((row) => row.kind !== "team").map((row) => ({ id: row.id, kind: row.kind, login: row.login }))];
  const teams = [...(review.requestedTeams ?? []), ...asked.filter((row) => row.kind === "team").map((row) => ({ id: row.id, slug: row.login }))];
  const reviewed = snapshot.reviews.filter((row) => row.sha === snapshot.headSha).map((row) => row.author);
  const assignees = (review.assignees ?? []).filter((person) => !sameId(person, snapshot.author));
  return { people, teams, reviewed, assignees };
}

const alreadyAsked = (entry, seen) => (entry.kind === "team" ? seen.teams.some((team) => matchTeam(entry, team)) : [...seen.people, ...seen.reviewed].some((person) => matchPerson(entry, person)));
const somebodyPresent = (snapshot, seen) => seen.teams.length > 0 || [...seen.people, ...seen.reviewed, ...seen.assignees].some((person) => isHuman(person) && !sameId(person, snapshot.author));
const nativeRuleOn = (entry, settings, review) => Object.entries(settings.nativeBotRules ?? {}).some(([rule, login]) => login === entry.who && (review.rules ?? []).includes(rule));

function pathsAnswer(entry, review) {
  const matched = (review.paths ?? []).some((path) => entry.when.paths.some((glob) => matchesGlob(glob, path)));
  if (matched) return { take: true };
  const why = review.pathsComplete === false ? "the list of changed files is incomplete and no known file matches" : "no changed file matches its paths";
  return { skip: `reviewer "${entry.name}": ${why}` };
}

function decide(entry, { snapshot, seen, settings, review }) {
  if (!entry.available) return { skip: noIdLine(entry.name) };
  if (entry.kind !== "team" && sameId(entry, snapshot.author)) return { skip: `reviewer "${entry.name}" is the author` };
  if (alreadyAsked(entry, seen)) return { skip: `reviewer "${entry.name}" is already asked or has reviewed this head` };
  if (entry.kind === "bot" && nativeRuleOn(entry, settings, review)) return { skip: `reviewer "${entry.name}" is asked by a native rule` };
  const waiting = waitingOf(entry, review, settings);
  if (entry.when === "fallback") return waiting === null ? { later: true } : { skip: `${waiting}, so the backup reviewer is skipped` };
  const verdict = entry.when === "always" ? { take: true } : pathsAnswer(entry, review);
  return verdict.take && waiting !== null ? { ...verdict, warn: waiting } : verdict;
}

function quiet(snapshot, settings) {
  if (snapshot.viewerPermission !== "write") return { stop: "native-only", notes: [NATIVE_ONLY] };
  if (snapshot.draft && settings.draftFirst === "wait") return { stop: "draft", notes: [DRAFT_NOTE] };
  return null;
}

function sorted(reviewers, context) {
  const taken = [];
  const later = [];
  const skipped = [];
  const warned = new Map();
  for (const entry of reviewers) {
    const verdict = decide(entry, context);
    if (verdict.take) {
      taken.push(entry);
      if (verdict.warn !== undefined) warned.set(entry, verdict.warn);
    } else if (verdict.later) later.push(entry);
    else skipped.push({ name: entry.name, why: verdict.skip });
  }
  const nobody = !somebodyPresent(context.snapshot, context.seen) && taken.length === 0;
  for (const entry of later) {
    if (nobody) taken.push(entry);
    else skipped.push({ name: entry.name, why: `reviewer "${entry.name}" is a fallback and somebody is already present` });
  }
  return { taken: withoutRepeats(taken), skipped, warned };
}

function limited(taken, room) {
  const people = taken.filter((entry) => entry.kind !== "team");
  const teams = taken.filter((entry) => entry.kind === "team");
  const keptPeople = people.slice(0, room);
  const keptTeams = teams.slice(0, Math.max(0, room - keptPeople.length));
  const dropped = [...people.slice(keptPeople.length), ...teams.slice(keptTeams.length)];
  return { keptPeople, keptTeams, dropped };
}

export function planRequests({ snapshot, reviewers, settings }) {
  const empty = { userLogins: [], botLogins: [], teamSlugs: [], union: true, skipped: [], notes: [] };
  const stopped = quiet(snapshot, settings);
  if (stopped !== null) return { ...empty, ...stopped };
  const review = snapshot.review ?? {};
  const seen = sightings(snapshot);
  const { taken, skipped, warned } = sorted(reviewers, { snapshot, seen, settings, review });
  const teams = review.requestedTeams ?? [];
  const pending = snapshot.requested.filter((row) => !teams.some((team) => team.id === row.who.id)).length + teams.length;
  const { keptPeople, keptTeams, dropped } = limited(taken, Math.max(0, settings.requestLimit - pending));
  const warnings = [...keptPeople, ...keptTeams].filter((entry) => warned.has(entry)).map((entry) => warned.get(entry));
  return {
    ...empty,
    userLogins: keptPeople.filter((entry) => entry.kind === "human").map((entry) => entry.who),
    botLogins: keptPeople.filter((entry) => entry.kind === "bot").map((entry) => entry.who),
    teamSlugs: keptTeams.map((entry) => entry.who),
    skipped: [...skipped, ...dropped.map((entry) => ({ name: entry.name, why: `reviewer "${entry.name}" does not fit in the ${settings.requestLimit} pending requests that GitHub allows` }))],
    notes: [...warnings, ...(snapshot.draft && settings.draftFirst === "warn" ? [DRAFT_WARNING] : [])],
  };
}

export function humanRequirementMet(snapshot) {
  const people = snapshot.requested.some((row) => isHuman(row.who) && !sameId(row.who, snapshot.author));
  return people || (snapshot.review?.requestedTeams ?? []).length > 0;
}
