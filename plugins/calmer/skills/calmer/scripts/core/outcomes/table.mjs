export const STATES = Object.freeze(["pending", "green", "red_blocking", "red_advisory", "stale", "unavailable", "timed_out"]);
export const MODES = Object.freeze(["blocking", "advisory", "gate", "approvals_count"]);

const BLOCKING = Object.freeze(["blocking", "gate", "approvals_count"]);
const row = (signal, match, state, reason) => Object.freeze({ signal, match: Object.freeze(match), state, reason });

export const SIGNAL_TABLE = Object.freeze([
  row("review.changes_requested", { mode: BLOCKING }, "red_blocking", "changes_requested"),
  row("review.changes_requested", { mode: ["advisory"] }, "red_advisory", null),
  row("review.approved", { head: ["current"] }, "green", null),
  row("review.approved", { head: ["older"] }, "stale", "approval_stale"),
  row("review.commented", {}, null, null),
  row("review.dismissed", {}, null, null),
  row("review.pending", {}, null, null),
  row("thread.open", { mode: ["blocking"] }, "red_blocking", "changes_requested"),
  row("thread.open", { mode: ["advisory", "approvals_count"] }, "red_advisory", null),
  row("thread.open", { mode: ["gate"], severity: ["top"] }, "red_blocking", "changes_requested"),
  row("thread.open", { mode: ["gate"], severity: ["lower"] }, "red_advisory", null),
  row("thread.unreadable", {}, "unavailable", "reviewer_unavailable"),
  row("request.waiting", { kind: ["human", "team"] }, "pending", "review_pending"),
  row("request.waiting", { kind: ["bot"], window: ["open"] }, "pending", "review_pending"),
  row("request.waiting", { kind: ["bot"], window: ["closed"], mode: ["advisory"] }, "timed_out", "review_skipped"),
  row("request.waiting", { kind: ["bot"], window: ["closed"], mode: BLOCKING, retried: [false] }, "timed_out", "review_pending"),
  row("request.waiting", { kind: ["bot"], window: ["closed"], mode: BLOCKING, retried: [true] }, "timed_out", "reviewer_timeout"),
  row("reviewer.no_id", {}, "unavailable", "reviewer_unavailable"),
  row("check.success", {}, "green", null),
  row("check.neutral", {}, "green", null),
  row("check.skipped", {}, "green", null),
  row("check.failure", {}, "red_blocking", "ci_red"),
  row("check.cancelled", {}, "red_blocking", "ci_red"),
  row("check.timed_out", {}, "red_blocking", "ci_red"),
  row("check.needs_action", {}, "red_blocking", "check_action_required"),
  row("check.queued", {}, "pending", "ci_running"),
  row("check.running", {}, "pending", "ci_running"),
  row("check.missing", { window: ["open"] }, "pending", "ci_running"),
  row("check.missing", { window: ["closed"] }, "unavailable", "blocked_by_rules"),
  row("check.unreadable", {}, "unavailable", "blocked_by_rules"),
]);

export function mapSignal(signal, facts = {}) {
  const found = SIGNAL_TABLE.find((entry) => entry.signal === signal && Object.entries(entry.match).every(([key, allowed]) => allowed.includes(facts[key])));
  return found === undefined ? null : { state: found.state, reason: found.reason };
}
