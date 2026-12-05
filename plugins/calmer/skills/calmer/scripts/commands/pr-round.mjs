import { createInterface } from "node:readline";
import { isatty } from "node:tty";
import { EXIT } from "../core/output.mjs";
import { replyCheckOf } from "../core/outcomes/contribution.mjs";
import { applyRound, previewRound, refOf } from "../core/outcomes/round-run.mjs";
import { reviewSettings } from "../core/outcomes/settings.mjs";
import { openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer pr round <n> [--replies <file>] [--apply <preview-id>]";
export const meta = { description: "plan a review round, show every reply, and send it after one confirmation", surfaces: "none", needs: ["github"], usage: USAGE, canary: { args: ["--bogus"] } };

const askLine = (output) => async (text) => {
  await output.line(text);
  return new Promise((resolve) => {
    const reader = createInterface({ input: process.stdin });
    reader.once("line", (answer) => {
      resolve(answer);
      reader.close();
    });
    reader.once("close", () => resolve(""));
  });
};

function settingsOf(kit, ctx) {
  const read = (key) => {
    const value = kit.config(key);
    return value === undefined || value === null ? undefined : value;
  };
  const settings = reviewSettings(read);
  return { reviewers: ctx.reviewers ?? settings.reviewers, policy: ctx.policy ?? settings.policy, resolvePersonThreads: read("permissions.resolve_person_threads") === true };
}

function envOf(kit, ctx, pull, settings) {
  return {
    kit, pull, changeHost: ctx.changeHost, ref: refOf(kit, pull), login: kit.login ?? ctx.login ?? null,
    ...settings,
    assertSendable: ctx.assertSendable,
    replyCheck: replyCheckOf({ kit, pull, who: ctx.who }),
    isTerminal: ctx.isTerminal ?? (isatty(0) && isatty(1)),
    output: ctx.output,
    prompt: ctx.prompt ?? askLine(ctx.output),
  };
}

export async function run(args, ctx) {
  const parsed = parseArgs(args, { values: ["--replies", "--apply"] });
  const pull = Number(parsed.positional[0]);
  if (parsed.problems.length > 0 || parsed.positional.length !== 1 || !Number.isInteger(pull) || pull < 1) return usageFailure(...parsed.problems, "usage: " + USAGE);
  if (parsed.options.apply !== undefined && parsed.options.replies !== undefined) return usageFailure("calmer: --apply sends the stored preview, so it takes no --replies", "usage: " + USAGE);
  const opened = openKit(ctx);
  if (opened.failure) return opened.failure;
  if (ctx.changeHost === null || ctx.changeHost === undefined) return { exit: EXIT.error, lines: ["calmer: this repository has no review host, so there is no round to run"], errors: [{ message: "no review host" }] };
  let settings;
  try {
    settings = settingsOf(opened.kit, ctx);
  } catch (error) {
    const message = "calmer: review settings cannot be read: " + error.message;
    return { exit: EXIT.error, lines: [message], errors: [{ message }] };
  }
  const env = envOf(opened.kit, ctx, pull, settings);
  return parsed.options.apply === undefined ? previewRound(env, parsed.options.replies) : applyRound(env, parsed.options.apply);
}
