import { EXIT } from "../core/output.mjs";
import { computeOutcomes } from "../core/outcomes.mjs";
import { configOf, reviewInputsOf } from "../core/reviewers/context.mjs";
import { parsePullArgument } from "../core/reviewers/pull-ref.mjs";
import { NO_REVIEWS, runRequestReviews } from "../core/reviewers/run.mjs";
import { REVIEW_OFF, reviewIsOff, settingsOf } from "../core/reviewers/settings.mjs";
import { planRerequests } from "../core/round.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer pr request-reviews <pr> [--ready] [--dry-run]";
export const meta = { description: "ask the configured reviewers who are not asked yet", surfaces: "none", needs: ["github"], usage: USAGE, canary: { args: [] } };

const failure = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });

export async function run(args, ctx) {
  const parsed = parseArgs(args, { switches: ["--ready", "--dry-run"] });
  if (parsed.problems.length > 0 || parsed.positional.length !== 1) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  if (!ctx.changeHost) return { exit: EXIT.ok, lines: [NO_REVIEWS], data: { wrote: false } };
  const ref = parsePullArgument(parsed.positional[0], ctx.identity);
  if (ref === null) return usageFailure(`calmer: "${parsed.positional[0]}" is not a pull request`);
  const config = configOf(ctx);
  if (config.failure !== undefined) return config.failure;
  if (reviewIsOff(config.read)) return { exit: EXIT.ok, lines: [REVIEW_OFF], data: { wrote: false } };
  const inputs = reviewInputsOf(config.read, ctx);
  if (inputs.problems.length > 0) return failure(...inputs.problems);
  const settings = settingsOf({ draftFirst: config.read("review.draft_first"), settleSeconds: config.read("review.settle_seconds"), perPersonCap: config.read("review.per_person_cap") });
  const now = typeof ctx.now === "function" ? ctx.now : Date.now;
  try {
    return await runRequestReviews({
      changeHost: ctx.changeHost, ref, reviewers: inputs.entries, settings, ready: parsed.options.ready === true, dryRun: parsed.options["dry-run"] === true,
      sleep: ctx.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))), now,
      outcomesOf: (snapshot) => {
        const policy = inputs.policyFor(ref.id);
        return computeOutcomes({ snapshot, reviewers: inputs.reviewers, policy, now: now(), overrides: policy.overrides });
      },
      planRerequests: (snapshot, outcomes) => planRerequests(snapshot, outcomes, { ...inputs.policy, reviewers: inputs.reviewers }),
    });
  } catch (error) {
    return failure(error.message);
  }
}
