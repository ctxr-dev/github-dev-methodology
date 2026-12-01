import { EXIT } from "../core/output.mjs";
import { rowsOf } from "../core/registry/rows.mjs";
import { readReviewers } from "../core/reviewers/people.mjs";
import { parsePullArgument } from "../core/reviewers/pull-ref.mjs";
import { outcomesOf, planRerequests } from "../core/reviewers/rerequests-stub.mjs";
import { NO_REVIEWS, runRequestReviews } from "../core/reviewers/run.mjs";
import { settingsOf } from "../core/reviewers/settings.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer pr request-reviews <pr> [--ready] [--dry-run]";
export const meta = { summary: "ask the configured reviewers who are not asked yet", usage: USAGE, canary: { args: [] } };

const failure = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });
const allowedRulesOf = (registry) => (registry === undefined ? [] : [...rowsOf(registry).values()].filter((row) => row.per_reviewer).map((row) => row.id.split(".").pop()));

function configOf(ctx) {
  const read = typeof ctx.config === "function" ? ctx.config : () => undefined;
  return (key) => {
    try {
      return read(key);
    } catch {
      return undefined;
    }
  };
}

export async function run(args, ctx) {
  const parsed = parseArgs(args, { switches: ["--ready", "--dry-run"] });
  if (parsed.problems.length > 0 || parsed.positional.length !== 1) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  if (!ctx.changeHost) return { exit: EXIT.ok, lines: [NO_REVIEWS], data: { wrote: false } };
  const ref = parsePullArgument(parsed.positional[0], ctx.identity);
  if (ref === null) return usageFailure(`calmer: "${parsed.positional[0]}" is not a pull request`);
  const read = configOf(ctx);
  const { entries, problems } = readReviewers(read("review.reviewers"), { allowedRules: allowedRulesOf(ctx.registry) });
  if (problems.length > 0) return failure(...problems);
  const settings = settingsOf({ draftFirst: read("review.draft_first"), settleSeconds: read("review.settle_seconds") });
  try {
    return await runRequestReviews({ changeHost: ctx.changeHost, ref, reviewers: entries, settings, ready: parsed.options.ready === true, dryRun: parsed.options["dry-run"] === true, sleep: ctx.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))), now: typeof ctx.now === "function" ? ctx.now : Date.now, outcomesOf, planRerequests });
  } catch (error) {
    return failure(error.message);
  }
}
