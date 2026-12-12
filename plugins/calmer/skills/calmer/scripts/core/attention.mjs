import { EXIT } from "./output.mjs";
import { computeOutcomes, projectOutcome } from "./outcomes.mjs";
import { eventOf } from "./outcomes/events.mjs";
import { budgetSpent, effectiveCaps } from "./outcomes/rounds.mjs";
import { scopedFacts } from "./outcomes/scoped.mjs";

export const UNKNOWN_READS_MAX = 3;

const call = (verdict, reason, extra = {}) => ({ verdict, reason, deciding: null, event: null, exit: null, scoped: false, ...extra });
const hand = (context, reason, deciding) => call(context.lease === null || context.lease === undefined ? "you" : "agent", reason, { deciding });
const decisionNeedsPeople = (snapshot) => snapshot.decision === "review_required" || snapshot.decision === "changes_requested";

function terminal({ snapshot }) {
  const queue = snapshot.queue;
  if (queue === null || queue === undefined) return null;
  if (queue.state === "merged") return call("done", "merged");
  if (queue.state === "closed") return call("done", "closed");
  if (queue.state === "left") return call("you", "left_queue", { exit: EXIT.error });
  return call("waiting", "queued", { position: queue.position });
}

function budget(context) {
  const reason = budgetSpent(context);
  return reason === null ? null : call("you", reason, { event: "handoff" });
}

function reds(context) {
  const found = context.counted.filter((outcome) => outcome.state === "red_blocking" && outcome.reason !== "check_action_required");
  const integration = { conflicts: "conflicts", behind: "behind_base" }[context.snapshot.mergeState] ?? null;
  if (found.length === 0 && integration === null) return null;
  if (found.length > 0 && integration === null && found.every((outcome) => outcome.answered)) return call("waiting", "changes_requested", { deciding: found[0] });
  return hand(context, found[0]?.reason ?? integration, found[0] ?? null);
}

function staleApproval(context) {
  const found = context.counted.find((outcome) => outcome.blocking && (outcome.state === "stale" || (outcome.state === "timed_out" && outcome.reason === "review_pending")));
  if (found === undefined) return null;
  if (found.state === "stale") return call("agent", "approval_stale", { deciding: found });
  return hand(context, "review_pending", found);
}

function needsYou(context) {
  const found = context.counted.find((outcome) => outcome.blocking && (outcome.state === "unavailable" || outcome.reason === "check_action_required" || (outcome.state === "timed_out" && outcome.reason === "reviewer_timeout")));
  return found === undefined ? null : call("you", found.reason, { deciding: found });
}

function pending(context) {
  const found = context.counted.find((outcome) => outcome.state === "pending");
  return found === undefined ? null : call("waiting", found.reason, { deciding: found });
}

function draft(context) {
  return context.drafted ? call("agent", "draft") : null;
}

const turnOrMaintainers = (context, reason) => (context.snapshot.viewerPermission === "read" ? call("waiting", "maintainers") : call("you", reason));

function blocked(context) {
  const { snapshot, pollState } = context;
  if (snapshot.mergeState === "blocked") return turnOrMaintainers(context, decisionNeedsPeople(snapshot) ? "approval_required" : "blocked_by_rules");
  if (snapshot.mergeState !== "unknown") return null;
  if ((pollState?.unknownReads ?? 0) < UNKNOWN_READS_MAX) return call("waiting", "ci_running");
  return turnOrMaintainers(context, "blocked_by_rules");
}

function ready(context) {
  if (context.snapshot.viewerPermission === "read") return call("waiting", "maintainers");
  const scope = scopedFacts(context);
  if (scope.waiting) return call("waiting", "scoped_wait");
  return call("ready", "all_green", { scoped: scope.holds });
}

const STEPS = Object.freeze([terminal, budget, reds, staleApproval, needsYou, pending, draft, blocked, ready]);

function exitOf(found) {
  if (found.verdict === "done") return EXIT.ok;
  if (found.verdict === "ready") return found.scoped ? EXIT.ok : EXIT.needsUser;
  return found.verdict === "you" ? EXIT.needsUser : EXIT.notReady;
}

function sinceOf(found, snapshot) {
  const deciding = found.deciding;
  if (deciding?.domain === "review" && deciding.requestedAt !== null) return deciding.requestedAt;
  if (deciding?.domain === "ci" && deciding.state === "pending") return snapshot.headPushedAt;
  return snapshot.updatedAt;
}

function whoOf(found, snapshot) {
  if (found.verdict === "done") return [];
  if (found.verdict === "waiting") return found.deciding?.person ? [found.deciding.person] : [];
  return [snapshot.author];
}

export function attention({ snapshot, reviewers = {}, policy = {}, authority = "ask", lease = null, now, pollState = { unknownReads: 0 } }) {
  const clock = typeof now === "number" ? now : Date.parse(now);
  const outcomes = computeOutcomes({ snapshot, reviewers, policy, now: clock, overrides: policy.overrides ?? [] });
  const drafted = snapshot.draft === true || snapshot.mergeState === "draft";
  const counted = drafted ? outcomes.filter((outcome) => outcome.domain === "ci") : outcomes;
  const context = { snapshot, outcomes, counted, drafted, authority, lease, now: clock, pollState, policy, reviewers, caps: effectiveCaps(policy, reviewers) };
  const found = STEPS.reduce((hit, step) => hit ?? step(context), null);
  return {
    verdict: found.verdict,
    event: found.event ?? eventOf(found.reason, found.deciding),
    reason: found.reason,
    needs_you: found.verdict === "you" || (found.verdict === "ready" && !found.scoped),
    since: sinceOf(found, snapshot),
    who: whoOf(found, snapshot),
    outcomes: outcomes.map(projectOutcome),
    exit: found.exit ?? exitOf(found),
    ...(found.position === undefined ? {} : { position: found.position }),
  };
}
