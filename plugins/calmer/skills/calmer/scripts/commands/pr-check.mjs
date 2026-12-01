import { EXIT } from "../core/output.mjs";
import { parsePullArgument } from "../core/reviewers/pull-ref.mjs";
import { measure } from "../core/size/measure.mjs";
import { releaseHints, ruleFindings } from "../core/size/pr-rules.mjs";
import { prSettings } from "../core/size/settings.mjs";
import { sizeVerdict } from "../core/size/verdict.mjs";
import { workingDiff } from "../core/size/working-diff.mjs";
import { createGit } from "../core/worktrees/git.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { runtimeOf } from "../core/worktrees/runtime.mjs";

const USAGE = "calmer pr check [<pr>] [--json]";
export const meta = { description: "check the size, the title and the disclosure of your change or of a pull request", surfaces: "none", needs: [], usage: USAGE, canary: { args: ["--bogus"] } };

const failure = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });

async function pullState({ ctx, ref }) {
  const snapshot = await ctx.changeHost.snapshot(ref, { pull: true });
  return { files: snapshot.pull.files, complete: snapshot.pull.filesComplete, pull: snapshot.pull };
}

export async function run(args, ctx) {
  const parsed = parseArgs(args, { switches: ["--json"] });
  if (parsed.problems.length > 0 || parsed.positional.length > 1) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const built = runtimeOf(ctx);
  if (built.failure !== undefined) return built.failure;
  const { runtime } = built;
  const settings = prSettings(runtime.config);
  let source;
  if (parsed.positional.length === 1) {
    if (!ctx.changeHost) return { exit: EXIT.ok, lines: ["this profile has no change host, so there is no pull request to check"], data: { checked: false } };
    const ref = parsePullArgument(parsed.positional[0], ctx.identity);
    if (ref === null) return usageFailure(`calmer: "${parsed.positional[0]}" is not a pull request`);
    try {
      source = await pullState({ ctx, ref });
    } catch (error) {
      return failure(`calmer: the pull request could not be read: ${error.message}`);
    }
  } else {
    const diff = workingDiff({ git: createGit({ exec: runtime.exec }), cwd: runtime.cwd });
    if (diff === null) return failure("calmer: there is no working diff to measure here");
    source = { files: diff.files, complete: diff.complete, pull: null };
  }
  const measured = measure(source.files, settings.exclude);
  const verdict = sizeVerdict({ mode: settings.sizeMode, measured, guide: settings.guide !== "off", complete: source.complete });
  const findings = source.pull === null ? [] : ruleFindings({ settings, pull: source.pull });
  const hints = source.pull === null ? [] : releaseHints({ style: settings.mergeStyle, release: settings.release });
  const exit = Math.max(verdict.exit, findings.length > 0 ? EXIT.notReady : EXIT.ok);
  return { exit, lines: [...verdict.lines, ...findings.map((text) => `finding: ${text}`), ...hints.map((text) => `hint: ${text}`)], data: { size: { lines: measured.lines, files: measured.files, excluded: measured.excluded, level: verdict.level }, findings } };
}
