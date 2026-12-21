import { attention as judge } from "../core/attention.mjs";
import { EXIT } from "../core/output.mjs";
import { contributionWatchOf } from "../core/reviewers/closed-contribution.mjs";
import { configOf, reviewInputsOf } from "../core/reviewers/context.mjs";
import { withFirstSeen } from "../core/reviewers/first-seen.mjs";
import { parsePullArgument } from "../core/reviewers/pull-ref.mjs";
import { releaseThrough } from "../core/reviewers/release-key.mjs";
import { NO_REVIEWS } from "../core/reviewers/run.mjs";
import { watchPull } from "../core/watch/loop.mjs";
import { peopleWaitWords } from "../core/watch/people-wait.mjs";
import { leaseOfPullFor } from "../core/watch/pull-lease.mjs";
import { lostText, placeText } from "../core/watch/stack.mjs";
import { waitOf } from "../core/watch/wait.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer pr watch <pr> [--events] [--json] [--bounded <sec>]";
export const meta = { description: "wait for a pull request and print one line for each change", surfaces: "none", needs: ["github"], usage: USAGE, canary: { args: [] } };

const failure = (...lines) => ({ exit: EXIT.error, lines, errors: lines.map((message) => ({ message })) });

const stampOf = (time) => new Date(time).toISOString();

function textOf(line, result, now) {
  const waited = result.verdict !== "agent" && result.since && result.who?.length > 0 ? waitOf({ since: result.since, now, who: result.who }) : null;
  const waitText = waited === null ? "" : ` (${waited.highlight ? "long wait: " : ""}${waited.text})`;
  const placeInQueue = line.position === undefined ? "" : `, position ${line.position}`;
  return `${line.ts} #${line.pr} ${line.event}: ${line.reason}${placeInQueue}${line.needs_you ? " [needs you]" : ""}${waitText}`;
}

export async function run(args, ctx) {
  const parsed = parseArgs(args, { values: ["--bounded"], switches: ["--events", "--json"] });
  const bounded = parsed.options.bounded === undefined ? null : Number(parsed.options.bounded);
  if (parsed.problems.length > 0 || parsed.positional.length !== 1 || (bounded !== null && !(bounded > 0))) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  if (!ctx.changeHost) return { exit: EXIT.ok, lines: [NO_REVIEWS], data: { wrote: false } };
  const ref = parsePullArgument(parsed.positional[0], ctx.identity);
  if (ref === null) return usageFailure(`calmer: "${parsed.positional[0]}" is not a pull request`);
  const config = configOf(ctx);
  if (config.failure !== undefined) return config.failure;
  const inputs = reviewInputsOf(config.read, ctx);
  if (inputs.problems.length > 0) return failure(...inputs.problems);
  const json = ctx.flags?.json === true || parsed.options.json === true || parsed.options.events === true;
  const now = typeof ctx.now === "function" ? ctx.now : Date.now;
  const leaseOfPull = leaseOfPullFor({ changeHost: ctx.changeHost, identity: ctx.identity, ref });
  const judged = ctx.attention ?? (async (snapshot, pollState) => judge({ snapshot, reviewers: inputs.reviewers, policy: inputs.policyFor(ref.id), authority: inputs.authority, lease: await leaseOfPull(ctx.lease ?? null), now: now(), pollState }));
  const contribution = contributionWatchOf({ ctx, ref, releaseKey: ctx.releaseKey });
  const attention = contribution === null ? judged : async (snapshot, pollState) => judged(await contribution.view(snapshot), pollState);
  const printed = [];
  const print = async (text) => (ctx.output?.line ? ctx.output.line(text) : printed.push(text));
  const printText = async (text) => (json ? ctx.output?.errorLine?.(text) : print(text));
  const pending = [];
  const result = await watchPull({
    changeHost: withFirstSeen({ ctx, changeHost: ctx.changeHost }), ref, attention, reviewers: inputs.reviewers, now, boundedSeconds: bounded, random: ctx.random ?? Math.random,
    sleep: ctx.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))),
    emit: (line, { result: found }) => pending.push(print(json ? JSON.stringify(line) : textOf(line, found, now()))),
    emitStack: (read) => { if (!json) pending.push(print(`${stampOf(now())} ${placeText(read, ref.number)}`)); },
    emitStackLost: () => { if (!json) pending.push(print(`${stampOf(now())} #${ref.number} ${lostText(ref.number)}`)); },
  });
  await Promise.all(pending);
  if (result.error !== undefined) return failure(`calmer: the watch stopped: ${result.error}`);
  if (result.peopleOnly === true) {
    const held = await leaseOfPull(ctx.lease ?? null);
    const released = held === null ? { exit: EXIT.ok, lines: [] } : await (ctx.releaseKey ?? ((key) => releaseThrough(ctx, key)))(held.key);
    if (!json) await print(peopleWaitWords({ pr: ref.number, result: result.last.result, snapshot: result.last.snapshot, reviewers: inputs.reviewers }));
    if (released.exit !== EXIT.ok) for (const text of released.lines) await printText(text);
    return { exit: released.exit, lines: printed, data: { last: result.last.result } };
  }
  if (contribution !== null && result.last?.result.event === "closed") {
    const ended = await contribution.end({ words: !json });
    for (const text of ended.lines) await printText(text);
    return { exit: ended.exit, lines: printed, data: { last: result.last.result } };
  }
  if (result.exit === EXIT.notReady && result.last !== null && result.last.result.verdict !== "agent" && !json) await print(`still waiting: ${result.last.result.reason}`);
  return { exit: result.exit, lines: printed, data: { last: result.last?.result ?? null } };
}
