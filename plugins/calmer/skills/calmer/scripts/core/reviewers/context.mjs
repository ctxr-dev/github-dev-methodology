import { join } from "node:path";
import { ASSETS_DIR } from "../config/context.mjs";
import { loggedOverrides } from "../outcomes/override.mjs";
import { reviewSettings } from "../outcomes/settings.mjs";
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

const settingOf = (read, ctx) => (key) => {
  const value = key === "review.reviewers" && ctx.reviewers !== undefined ? ctx.reviewers : read(key);
  return value === null ? undefined : value;
};

function loggedFor(ctx, pr) {
  const built = runtimeOf(ctx);
  const store = built.failure === undefined ? built.runtime : {};
  return store.home === undefined || store.atomic === undefined ? [] : loggedOverrides({ atomic: store.atomic, home: store.home, pr });
}

const policyFor = (policy, ctx) => (pr) => ({ ...policy, overrides: [...new Set([...(policy.overrides ?? []), ...loggedFor(ctx, pr)])].sort() });

export function reviewInputsOf(read, ctx) {
  const settings = reviewSettings(settingOf(read, ctx));
  const { entries, problems } = readReviewers(ctx.reviewers ?? read("review.reviewers"), { allowedRules: allowedRulesOf(ctx) });
  const policy = ctx.policy ?? settings.policy;
  return {
    reviewers: settings.reviewers,
    entries,
    problems,
    policy,
    policyFor: policyFor(policy, ctx),
    authority: read("permissions.merge") ?? "ask",
  };
}
