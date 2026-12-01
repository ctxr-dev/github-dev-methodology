import { join } from "node:path";
import { ASSETS_DIR } from "../config/context.mjs";
import { reviewDefaults } from "../outcomes.mjs";
import { loadRegistry } from "../registry/load.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { runtimeOf } from "../worktrees/runtime.mjs";
import { readReviewers } from "./people.mjs";

const quiet = (read) => (key) => {
  try {
    return read(key);
  } catch {
    return undefined;
  }
};

const allowedRulesOf = (ctx) => [...rowsOf(ctx.registry ?? loadRegistry(join(ASSETS_DIR, "registry"))).values()].filter((row) => row.per_reviewer).map((row) => row.id.split(".").pop());

export function configOf(ctx) {
  const built = runtimeOf(ctx);
  return built.failure === undefined ? { read: quiet(built.runtime.config) } : { failure: built.failure };
}

export function reviewInputsOf(read, ctx) {
  const defaults = reviewDefaults();
  const configured = ctx.reviewers ?? read("review.reviewers");
  const timeouts = read("review.timeout_min") ?? defaults.timeout_min;
  const { entries, problems } = readReviewers(configured, { allowedRules: allowedRulesOf(ctx) });
  return {
    reviewers: Object.fromEntries(Object.entries(configured ?? {}).filter(([, entry]) => entry !== null)),
    entries,
    problems,
    policy: ctx.policy ?? { timeout_min: timeouts.bot ?? defaults.timeout_min.bot, round_cap: read("review.round_cap") ?? defaults.round_cap },
    authority: read("permissions.merge") ?? "ask",
  };
}
