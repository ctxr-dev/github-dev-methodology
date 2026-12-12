import { judgeMerge } from "../core/merge/judge.mjs";
import { outcomeGate } from "../core/merge/outcome-gate.mjs";
import { EXIT } from "../core/output.mjs";
import { configOf, reviewInputsOf } from "../core/reviewers/context.mjs";
import { parsePullArgument } from "../core/reviewers/pull-ref.mjs";
import { prSettings } from "../core/size/settings.mjs";
import { sizeFor } from "../core/size/verdict.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { runtimeOf } from "../core/worktrees/runtime.mjs";

const USAGE = "calmer merge <pr> [--json]";
export const meta = { description: "merge one pull request that is ready, and print what the merge was based on", surfaces: ["claude", "omp", "codex"], needs: ["github"], usage: USAGE, canary: { args: ["--bogus"] } };

export const POLL_MS = 5000;
export const WAIT_MS = 300000;

const stop = (exit, lines, data) => ({ exit, lines, data, ...(exit === EXIT.error ? { errors: lines.map((message) => ({ message })) } : {}) });
const queuedText = (read) => `queued, position ${read.entry?.position ?? "unknown"}`;

async function followMerge({ host, ref, print, clock, sleep }) {
  if (typeof host.queue !== "function") return stop(EXIT.ok, ["the merge was accepted; run calmer pr watch to follow it"], { merged: false });
  const started = clock();
  let queued = false;
  let said = "";
  for (;;) {
    const read = await host.queue(ref);
    if (read.state === "merged") {
      await print("merged");
      return stop(EXIT.ok, [], { merged: true });
    }
    if (read.state === "closed") return stop(EXIT.error, ["calmer: the pull request was closed without a merge"], { merged: false });
    if (read.state === "enqueued") {
      queued = true;
      const text = queuedText(read);
      if (text !== said) await print(text);
      said = text;
    } else if (queued) return stop(EXIT.error, ["calmer: the pull request left the merge queue without a merge"], { merged: false });
    if (clock() - started >= WAIT_MS) return stop(EXIT.notReady, [`not merged yet${queued ? `, ${said}` : ""}: run calmer pr watch ${ref.number} to keep waiting`], { merged: false });
    await sleep(POLL_MS);
  }
}

export async function run(args, ctx) {
  const parsed = parseArgs(args, { switches: ["--json"] });
  if (parsed.problems.length > 0 || parsed.positional.length !== 1) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const host = ctx.changeHost;
  if (!host) return stop(EXIT.ok, ["this profile has no change host, so there is nothing to merge here"], { merged: false });
  if (typeof host.merge !== "function" || typeof host.snapshot !== "function") return stop(EXIT.error, ["calmer: this change host cannot merge"], { merged: false });
  const ref = parsePullArgument(parsed.positional[0], ctx.identity);
  if (ref === null) return usageFailure(`calmer: "${parsed.positional[0]}" is not a pull request`);
  const built = runtimeOf(ctx);
  if (built.failure !== undefined) return built.failure;
  const { runtime } = built;
  const settings = prSettings(runtime.config);
  if (settings.mergePermission === "never") return stop(EXIT.error, ["calmer: merging is switched off here (permissions.merge is never)"], { merged: false });
  const printed = [];
  const print = async (text) => (ctx.output?.line ? ctx.output.line(text) : printed.push(text));
  let snapshot;
  try {
    snapshot = await host.snapshot(ref, { pull: true });
  } catch (error) {
    return stop(EXIT.error, [`calmer: the pull request could not be read: ${error.message}`], { merged: false });
  }
  const verdict = judgeMerge({ snapshot, automatic: settings.mergePermission === "scoped" });
  for (const line of verdict.evidence) await print(line);
  if (verdict.ended === "merged") return stop(EXIT.ok, [...printed, verdict.reasons[0]], { merged: true });
  if (verdict.ended === "closed") return stop(EXIT.error, [`calmer: ${verdict.reasons[0]}`], { merged: false });
  if (!verdict.ready) return stop(EXIT.notReady, [...printed, ...verdict.reasons.map((reason) => `not ready: ${reason}`)], { merged: false, reasons: verdict.reasons });
  const inputs = reviewInputsOf(configOf(ctx).read, ctx);
  if (inputs.problems.length > 0) return stop(EXIT.error, inputs.problems, { merged: false });
  const clock = typeof runtime.now === "function" ? runtime.now : Date.now;
  const gate = outcomeGate({ snapshot, inputs, ref, lease: ctx.lease ?? null, now: clock() });
  for (const line of gate.lines) await print(line);
  if (!gate.ready) return stop(EXIT.notReady, [...printed, ...gate.reasons.map((reason) => `not ready: ${reason}`)], { merged: false, reasons: gate.reasons, verdict: gate.verdict });
  const { verdict: size } = sizeFor(settings, { files: snapshot.pull.files, complete: snapshot.pull.filesComplete });
  if (size.exit !== EXIT.ok) return stop(size.exit, [...printed, ...size.lines, "refused: the pull request is over the size limit"], { merged: false, size: size.level });
  try {
    await host.merge(ref, { sha: snapshot.headSha, method: settings.mergeStyle });
  } catch (error) {
    if (error?.name === "MergeRefused") return stop(EXIT.notReady, [...printed, `refused: ${error.reason}`], { merged: false, reason: error.reason });
    throw error;
  }
  const sleep = ctx.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const result = await followMerge({ host, ref, print, clock, sleep });
  return { ...result, lines: [...printed, ...result.lines], data: { ...result.data, sha: snapshot.headSha, method: settings.mergeStyle } };
}
