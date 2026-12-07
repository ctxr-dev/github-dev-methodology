import { STANDING_RULESET } from "../../e2e/live/rulesets.mjs";

export const QUEUE_PARAMETERS = Object.freeze({
  check_response_timeout_minutes: 60,
  grouping_strategy: "ALLGREEN",
  max_entries_to_build: 5,
  max_entries_to_merge: 5,
  merge_method: "SQUASH",
  min_entries_to_merge: 2,
  min_entries_to_merge_wait_minutes: 5,
});

export const rule = (type, parameters) => (parameters === undefined ? { type } : { type, parameters });

export const ruleset = (changes = {}) => ({
  id: 42,
  name: STANDING_RULESET,
  target: "branch",
  enforcement: "active",
  conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
  rules: [rule("deletion"), rule("non_fast_forward"), rule("pull_request", { required_approving_review_count: 0 }), rule("merge_queue", QUEUE_PARAMETERS)],
  bypass_actors: [],
  current_user_can_bypass: "never",
  ...changes,
});

export const withoutRule = (type) => ruleset({ rules: ruleset().rules.filter((entry) => entry.type !== type) });

export const ok = (body) => ({ status: 0, stdout: typeof body === "string" ? body : JSON.stringify(body), stderr: "" });
export const httpError = (code, text) => ({ status: 1, stdout: "", stderr: `gh: ${text} (HTTP ${code})` });
export const failed = (checks) => checks.filter((check) => !check.ok);
export const names = (checks) => checks.map((check) => check.name).join("\n");
