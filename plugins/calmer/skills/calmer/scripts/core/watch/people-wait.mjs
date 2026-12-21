import { readFileSync } from "node:fs";
import { personMatches } from "../outcomes/people.mjs";

const COPY_FILE = new URL("../../../assets/documents/reviewers-watch/people-wait.json", import.meta.url);
const PEOPLE = Object.freeze(["human", "team"]);

const clockOf = (iso) => (typeof iso === "string" && iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "an unknown time");

export function waitsOnPeople(result) {
  if (result?.verdict !== "waiting" || result.reason !== "review_pending") return false;
  const pending = (result.outcomes ?? []).filter((outcome) => outcome.state === "pending");
  return pending.length > 0 && pending.every((outcome) => PEOPLE.includes(outcome.kind));
}

export function askedEveryone(result, { snapshot, reviewers }) {
  const requested = snapshot?.requested ?? [];
  const reviews = snapshot?.reviews ?? [];
  const asked = (reviewer) => requested.some((entry) => personMatches(reviewer, entry.who)) || reviews.some((review) => review.sha === snapshot.headSha && personMatches(reviewer, review.author));
  const unasked = (outcome) => reviewers?.[outcome.reviewer] !== undefined && !asked(reviewers[outcome.reviewer]);
  return !result.outcomes.filter((outcome) => outcome.state === "pending").some(unasked);
}

function waitersOf({ result, snapshot, reviewers }) {
  const requested = snapshot?.requested ?? [];
  return result.outcomes
    .filter((outcome) => outcome.state === "pending")
    .map((outcome) => {
      const entry = reviewers?.[outcome.reviewer];
      const asked = entry === undefined ? undefined : requested.find((row) => personMatches(entry, row.who));
      return { name: asked?.who?.login ?? outcome.reviewer, at: asked?.at ?? null };
    });
}

const oldestOf = (times) => times.reduce((first, time) => (first === null || Date.parse(time) < Date.parse(first) ? time : first), null);

export const peopleWaitTemplate = () => JSON.parse(readFileSync(COPY_FILE, "utf8")).texts["PW-WAITS"];

export function peopleWaitWords({ pr, result, snapshot, reviewers }) {
  const template = peopleWaitTemplate();
  const waiters = waitersOf({ result, snapshot, reviewers });
  const since = oldestOf(waiters.map((waiter) => waiter.at).filter((at) => typeof at === "string"));
  const values = { pr, who: [...new Set(waiters.map((waiter) => waiter.name))].join(", "), time: clockOf(since ?? result.since) };
  return template.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}
