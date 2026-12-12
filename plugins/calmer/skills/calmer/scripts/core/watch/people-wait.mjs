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
  const unasked = (outcome) => reviewers?.[outcome.reviewer] !== undefined && !requested.some((entry) => personMatches(reviewers[outcome.reviewer], entry.who));
  return !result.outcomes.filter((outcome) => outcome.state === "pending").some(unasked);
}

function namesOf(result) {
  const logins = result.who.map((person) => person.login);
  return (logins.length > 0 ? logins : result.outcomes.filter((outcome) => outcome.state === "pending").map((outcome) => outcome.reviewer)).join(", ");
}

export const peopleWaitTemplate = () => JSON.parse(readFileSync(COPY_FILE, "utf8")).texts["PW-WAITS"];

export function peopleWaitWords({ pr, result }) {
  const template = peopleWaitTemplate();
  const values = { pr, who: namesOf(result), time: clockOf(result.since) };
  return template.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}
