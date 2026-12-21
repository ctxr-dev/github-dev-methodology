import { reviewDefaults } from "./defaults.mjs";
import { minutesFor } from "./minutes.mjs";
import { permissionUnreadable, personMatches } from "./people.mjs";
import { MODES, mapSignal } from "./table.mjs";

const DECISIVE = Object.freeze(["approved", "changes_requested"]);
const MINUTE = 60000;
const RANK = Object.freeze({ red_blocking: 0, unavailable: 1, red_advisory: 2 });

const latest = (items) => items.reduce((best, item) => (best === null || Date.parse(item.at) >= Date.parse(best.at) ? item : best), null);

export function modeOf(reviewer, defaults = reviewDefaults(), policy = {}) {
  const own = reviewer.rules?.mode;
  if (MODES.includes(own)) return own;
  const configured = policy?.mode?.[reviewer.kind];
  if (MODES.includes(configured)) return configured;
  return defaults.mode[reviewer.kind] ?? "blocking";
}

export function timeoutMinutes(reviewer, policy, defaults = reviewDefaults()) {
  if (reviewer.kind !== "bot") return null;
  const own = reviewer.rules?.timeout_min;
  if (Number.isInteger(own) && own > 0) return own;
  const configured = minutesFor(policy?.timeout_min, "bot");
  if (configured !== null) return configured;
  return defaults.timeout_min.bot ?? null;
}

export const threadSettled = (thread, snapshot) => thread.resolved === true || thread.outdated === true || thread.lastAuthor?.id === snapshot.author?.id;

function threadOpen(thread, mode, onHead, overrides) {
  if (mode !== "gate" || thread.severity !== "top") return thread.resolved !== true;
  return !overrides.includes(thread.id) && (thread.outdated !== true || !onHead);
}

const worst = (mapped) => mapped.filter((item) => item !== null && item.state !== null).sort((a, b) => RANK[a.state] - RANK[b.state])[0] ?? null;

function waitingState({ reviewer, mode, asked, snapshot, now, policy }) {
  const minutes = timeoutMinutes(reviewer, policy);
  const pending = { state: "pending", reason: "review_pending" };
  if (minutes === null) return mapSignal("request.waiting", { kind: reviewer.kind }) ?? pending;
  const span = minutes * MINUTE;
  const closed = now - Math.max(Date.parse(snapshot.headPushedAt), Date.parse(asked.at)) >= span;
  const retried = Date.parse(asked.at) - Date.parse(snapshot.headPushedAt) >= span;
  return mapSignal("request.waiting", { kind: reviewer.kind, window: closed ? "closed" : "open", mode, retried }) ?? pending;
}

const owesVerdict = (reviewer, blocking, snapshot) => blocking && reviewer.when === "always" && reviewer.kind !== "team" && reviewer.id !== snapshot.author?.id;

export function reviewerOutcome({ name, reviewer, snapshot, now, policy = {}, overrides = [] }) {
  const mode = modeOf(reviewer, undefined, policy);
  const blocking = mode !== "advisory";
  const record = (found, extra = {}) => ({ reviewer: name, kind: reviewer.kind, domain: "review", blocking, answered: false, requestedAt: null, person: null, ...found, ...extra });
  if (!reviewer.id) return record(mapSignal("reviewer.no_id"));
  const mine = (person) => personMatches(reviewer, person);
  const reviews = (snapshot.reviews ?? []).filter((review) => mine(review.author));
  const threads = (snapshot.threads ?? []).filter((thread) => mine(thread.author));
  const asked = (snapshot.requested ?? []).find((entry) => mine(entry.who)) ?? null;
  const decisive = latest(reviews.filter((review) => DECISIVE.includes(review.state)));
  const verdictless = (review) => blocking && reviewer.kind === "human" && review.state === "commented";
  const counts = (review) => review.state !== "pending" && review.state !== "dismissed" && !verdictless(review);
  const onHead = reviews.some((review) => review.sha === snapshot.headSha && counts(review));
  const person = asked?.who ?? threads[0]?.author ?? decisive?.author ?? null;
  const open = threads.filter((thread) => threadOpen(thread, mode, onHead, overrides));
  const reds = open.map((thread) => mapSignal("thread.open", { mode, severity: thread.severity }));
  if (decisive?.state === "changes_requested") reds.push(mapSignal("review.changes_requested", { mode }));
  if (threads.some((thread) => thread.unavailable === true || permissionUnreadable(thread.author))) return record(mapSignal("thread.unreadable"), { blocking: true, person });
  const red = worst(reds);
  if (red !== null) {
    const rested = decisive?.state !== "changes_requested" || decisive.sha === snapshot.headSha;
    const answeredBy = (thread) => (mode === "gate" ? thread.lastAuthor?.id === snapshot.author?.id : threadSettled(thread, snapshot));
    const answered = red.state === "red_blocking" && open.length > 0 && open.every(answeredBy) && rested;
    return record(red, { answered, person });
  }
  if (decisive?.state === "approved") {
    if (decisive.sha === snapshot.headSha) return record(mapSignal("review.approved", { head: "current" }), { person });
    if (asked === null || onHead) return record(mapSignal("review.approved", { head: "older" }), { person });
  }
  if (asked !== null && !onHead) return record(waitingState({ reviewer, mode, asked, snapshot, now, policy }), { requestedAt: asked.at, person });
  if (reviews.some(counts) || (reviews.length === 0 && threads.length > 0)) return record({ state: "green", reason: null }, { person });
  if (!owesVerdict(reviewer, blocking, snapshot)) return null;
  const owed = { at: snapshot.headPushedAt };
  return record(waitingState({ reviewer, mode, asked: owed, snapshot, now, policy }), { requestedAt: owed.at, person: { id: reviewer.id, login: reviewer.who, kind: reviewer.kind } });
}
