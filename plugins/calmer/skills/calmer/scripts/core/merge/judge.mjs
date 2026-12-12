export const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const RED = new Set(["failure", "timed_out", "cancelled", "needs_action"]);
const BLOCKING = Object.freeze({
  blocked: "the branch rules block the merge",
  behind: "the branch is behind its base",
  conflicts: "the branch has conflicts with its base",
  draft: "the pull request is a draft",
  unknown: "GitHub has not worked out the merge state yet",
});
const ENDED = Object.freeze({
  merged: "the pull request is already merged",
  closed: "the pull request was closed without a merge",
});

const names = (checks) => checks.map((check) => check.name).join(", ");
const latestFirst = (left, right) => Date.parse(left.at) - Date.parse(right.at);

export function evidenceLines(snapshot) {
  const checks = snapshot.checks ?? [];
  const shown = checks.map((check) => `${check.name} ${check.state === "completed" ? check.result : check.state}${check.required ? " (required)" : ""}`);
  const verdicts = new Map();
  for (const review of [...(snapshot.reviews ?? [])].sort(latestFirst)) verdicts.set(review.author.login, review.state);
  return [
    `head: ${snapshot.headSha}`,
    checks.length === 0 ? "checks: no checks ran" : `checks: ${shown.join(", ")}`,
    verdicts.size === 0 ? "reviews: none" : `reviews: ${[...verdicts].map(([login, state]) => `${login} ${state}`).join(", ")}`,
  ];
}

export function judgeMerge({ snapshot, automatic = false }) {
  const checks = snapshot.checks ?? [];
  const required = checks.filter((check) => check.required);
  const unfinished = required.filter((check) => check.state !== "completed");
  const red = required.filter((check) => check.state === "completed" && RED.has(check.result));
  const succeeded = required.filter((check) => check.state === "completed" && check.result === "success");
  const noChecks = checks.length === 0 || snapshot.ci?.state === "missing";
  const ended = Object.hasOwn(ENDED, snapshot.queue?.state) ? snapshot.queue.state : null;
  if (ended !== null) return Object.freeze({ ready: false, ended, reasons: Object.freeze([ENDED[ended]]), noChecks, evidence: Object.freeze(evidenceLines(snapshot)) });
  const reasons = [];
  if (!FULL_SHA.test(String(snapshot.headSha))) reasons.push("the head commit is not a full sha");
  const state = snapshot.draft === true ? "draft" : snapshot.mergeState;
  if (Object.hasOwn(BLOCKING, state)) reasons.push(BLOCKING[state]);
  if (snapshot.queue !== null && snapshot.queue !== undefined) reasons.push(`it is already in the merge queue, position ${snapshot.queue.position}`);
  if (snapshot.decision === "changes_requested") reasons.push("a reviewer asked for changes");
  if (snapshot.decision === "review_required") reasons.push("a review is still required");
  if (unfinished.length > 0) reasons.push(`required checks have not finished: ${names(unfinished)}`);
  if (red.length > 0) reasons.push(`required checks failed: ${names(red)}`);
  if (automatic && succeeded.length === 0) reasons.push(noChecks ? "no checks ran, and an automatic merge needs one required check to succeed" : "an automatic merge needs one required check to succeed and none did");
  return Object.freeze({ ready: reasons.length === 0, ended: null, reasons: Object.freeze(reasons), noChecks, evidence: Object.freeze(evidenceLines(snapshot)) });
}
