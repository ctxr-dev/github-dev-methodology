import { redHeadCount } from "./outcomes/rounds.mjs";
import { effectiveCaps } from "./outcomes/rounds.mjs";
import { threadSettled } from "./outcomes/reviewer.mjs";

const BUCKETS = Object.freeze({ human: "userLogins", bot: "botLogins", team: "teamSlugs" });

function peopleOf(snapshot) {
  return [...(snapshot.reviews ?? []).map((review) => review.author), ...(snapshot.threads ?? []).map((thread) => thread.author), ...(snapshot.requested ?? []).map((entry) => entry.who)];
}

function identify(outcome, snapshot, reviewers) {
  const configured = reviewers[outcome.reviewer];
  if (configured?.id) return { login: configured.who, id: configured.id };
  const person = peopleOf(snapshot).find((candidate) => candidate?.login === outcome.reviewer);
  return person === undefined ? null : { login: person.login, id: person.id };
}

const latestDecisive = (reviews) => reviews.filter((review) => review.state === "approved" || review.state === "changes_requested").sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] ?? null;

function due(outcome, decisive, snapshot) {
  const red = outcome.state === "red_blocking" || outcome.state === "red_advisory";
  if (red) return decisive?.state === "changes_requested" && decisive.sha !== snapshot.headSha ? "red" : null;
  if (outcome.state === "stale") return "stale";
  return outcome.state === "timed_out" && outcome.reason === "review_pending" ? "retry" : null;
}

export function planRerequests(snapshot, outcomes, policy = {}, reviewers = {}) {
  const plan = { userLogins: [], botLogins: [], teamSlugs: [] };
  if (redHeadCount(snapshot.history?.reviewRedHeads) > effectiveCaps(policy, reviewers).review) return plan;
  const pushed = Date.parse(snapshot.headPushedAt);
  for (const outcome of outcomes) {
    const bucket = BUCKETS[outcome.kind];
    const who = bucket === undefined ? null : identify(outcome, snapshot, reviewers);
    if (who === null) continue;
    const reviews = (snapshot.reviews ?? []).filter((review) => review.author.id === who.id);
    const why = due(outcome, latestDecisive(reviews), snapshot);
    if (why === null) continue;
    const askedOnHead = (snapshot.requested ?? []).some((entry) => entry.who.id === who.id && Date.parse(entry.at) >= pushed);
    if (askedOnHead && why !== "retry") continue;
    const threads = (snapshot.threads ?? []).filter((thread) => thread.author.id === who.id);
    if (!threads.every((thread) => threadSettled(thread, snapshot))) continue;
    if (!plan[bucket].includes(who.login)) plan[bucket].push(who.login);
  }
  for (const bucket of Object.values(BUCKETS)) plan[bucket].sort();
  return plan;
}
