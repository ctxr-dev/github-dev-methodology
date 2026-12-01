const BY_REASON = Object.freeze({
  all_green: "ready", scoped_wait: "ready", ci_running: "ci", ci_red: "ci", check_action_required: "ci", review_pending: "review", changes_requested: "review",
  approval_stale: "review", review_skipped: "review", reviewer_timeout: "review", reviewer_unavailable: "review", approval_required: "handoff", conflicts: "ci",
  behind_base: "ci", draft: "ci", queued: "queue", left_queue: "queue", round_cap_ci: "handoff", round_cap_review: "handoff", merged: "merged", closed: "closed", maintainers: "review",
});

export function eventOf(reason, deciding) {
  if (reason === "blocked_by_rules") return deciding?.domain === "ci" ? "ci" : "handoff";
  return BY_REASON[reason] ?? "handoff";
}
