import { decideOutbound } from "../../core/secrets/outbound.mjs";
import { kitOf } from "./kit.mjs";
import { createUpstreamGuard } from "./upstream-guard.mjs";

const KINDS = Object.freeze({ allow: "clean", ask: "contextual", deny: "anchored" });

const callOf = (request) => (request.class === "mcp" ? { kind: "mcp", name: request.name, input: request.fields ?? {} } : { kind: "bash", command: String(request.text ?? "") });

const verdictOf = (answer) => (answer.decision === "allow" ? { kind: KINDS.allow } : { kind: KINDS[answer.decision], reason: answer.reason });

function composeChecks(checks) {
  const live = checks.filter((check) => typeof check === "function");
  return async (given) => {
    for (const check of live) {
      const found = await check(given);
      if (found?.denied === true) return found;
    }
    return null;
  };
}

export function createOutbound({ client, ports }) {
  if (typeof ports?.home !== "string") return undefined;
  return async (request) => {
    const kit = kitOf(ports);
    const cwd = typeof ports.cwd === "string" ? ports.cwd : process.cwd();
    const guard = createUpstreamGuard({ kit, ports, cwd });
    const answer = await decideOutbound({
      client, hasUi: ports.hasUI === true, call: callOf(request), env: kit.env, cwd, masker: kit.masker, texts: kit.texts,
      block: { home: kit.home, atomic: kit.atomic }, startedAt: kit.startedAt, now: kit.now, deadlineMs: kit.deadlineMs, extraCheck: composeChecks([guard.extraCheck, ports.extraCheck]),
    });
    if (answer.decision === "deny") return verdictOf(answer);
    const heredoc = await guard.heredocCheck(request);
    return heredoc === null ? verdictOf(answer) : { kind: KINDS.deny, reason: heredoc.reason };
  };
}
