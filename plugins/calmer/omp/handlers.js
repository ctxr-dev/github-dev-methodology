import { checkedDecision, resultPatch } from "./answers.js";
import { isReadTool, payloadOf, resultPayloadOf } from "./calls.js";
import { DeadlineExceeded, withDeadline } from "./deadline.js";

export const CLIENT = "omp";
export const WATCHDOG_MS = 50000;
export const RESULT_DEADLINE_MS = 45000;
export const OMP_CHECK_BUDGET_MS = 35000;
export const BROKEN_REASON = "Calmer's hook is broken: run `calmer doctor` in a terminal";
export const TOO_SLOW_REASON = "Calmer could not check this call in time: it is too slow to check.";
export const DECLINED_REASON = "Calmer: the owner declined this call";
export const UNCHECKED_RESULT = "Calmer could not check this result for secrets, so it is not shown. Run `calmer doctor` in a terminal.";

export function uncheckedResult(event) {
  return { content: [{ type: "text", text: UNCHECKED_RESULT }], details: {}, isError: event?.isError === true };
}

const isTooSlow = (error) => error instanceof DeadlineExceeded || error?.budgetSpent === true;

export function createHandlers({ portsOf, runHook, stamps, maskHost, escapeReason, fallback, env = process.env, now = Date.now, watchdogMs = WATCHDOG_MS, resultDeadlineMs = RESULT_DEADLINE_MS }) {
  const blocked = (reason) => ({ block: true, reason: escapeReason(reason) });

  async function confirmed(ctx, reason) {
    try {
      return (await ctx.ui.confirm("Calmer", reason)) === true;
    } catch {
      return false;
    }
  }

  async function applied(answer, ctx, home) {
    if (answer.d === "allow") {
      if (answer.k === "doctor") stamps.doctor(home);
      else stamps.pre(home);
      return undefined;
    }
    if (answer.d === "ask" && ctx?.hasUI === true) return (await confirmed(ctx, answer.r)) ? undefined : blocked(DECLINED_REASON);
    return blocked(answer.r);
  }

  async function toolCall(event, ctx) {
    if (isReadTool(event?.toolName)) return undefined;
    let ports;
    try {
      ports = portsOf();
    } catch {
      return fallback(event);
    }
    if (ports.home === null) return undefined;
    try {
      const payload = payloadOf(event, ctx, env);
      const answer = checkedDecision(await withDeadline(runHook({ client: CLIENT, event: "PreToolUse", payload, env, ports: { ...ports, startedAt: now(), deadlineMs: ports.deadlineMs ?? OMP_CHECK_BUDGET_MS } }), watchdogMs));
      return await applied(answer, ctx, ports.home);
    } catch (error) {
      stamps.failed(ports.home);
      return blocked(isTooSlow(error) ? TOO_SLOW_REASON : BROKEN_REASON);
    }
  }

  async function toolResult(event, ctx) {
    let ports;
    try {
      ports = portsOf();
    } catch {
      return uncheckedResult(event);
    }
    if (ports.home === null) return undefined;
    try {
      const out = await withDeadline(maskHost.run({ payload: resultPayloadOf(event, ctx, env), ports: { ...ports, startedAt: now() } }), resultDeadlineMs);
      return resultPatch(out);
    } catch {
      maskHost.abandon();
      stamps.failed(ports.home);
      return uncheckedResult(event);
    } finally {
      stamps.post(ports.home);
    }
  }

  return Object.freeze({ toolCall, toolResult });
}
