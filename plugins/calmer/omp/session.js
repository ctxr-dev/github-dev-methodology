import { sessionIdOf } from "./calls.js";
import { withDeadline } from "./deadline.js";
import { WATCHDOG_MS } from "./handlers.js";

export const BANNER_TYPE = "calmer-session";

export function createSession({ portsOf, runHook, stamps, env = process.env, now = Date.now, watchdogMs = WATCHDOG_MS }) {
  let owed = null;

  async function bannerFor(ctx) {
    let ports;
    try {
      ports = portsOf();
    } catch {
      return null;
    }
    if (ports.home === null) return null;
    try {
      const payload = { session_id: sessionIdOf(ctx), cwd: ctx?.cwd };
      const answer = await withDeadline(runHook({ client: "omp", event: "SessionStart", payload, env, ports: { ...ports, startedAt: now() } }), watchdogMs);
      const text = answer?.out?.additionalContext;
      return typeof text === "string" && text !== "" ? text : null;
    } catch {
      stamps.failed(ports.home);
      return null;
    }
  }

  function deliver(text, pi) {
    try {
      pi.sendMessage({ customType: BANNER_TYPE, content: text, display: false }, { deliverAs: "nextTurn" });
      owed = null;
    } catch {
      owed = text;
    }
  }

  async function sessionStart(event, ctx, pi) {
    const text = await bannerFor(ctx);
    if (text !== null) deliver(text, pi);
  }

  function input(event, ctx, pi) {
    if (owed !== null) deliver(owed, pi);
    return undefined;
  }

  return Object.freeze({ sessionStart, input });
}
