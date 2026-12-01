import { decideOutbound } from "../../core/secrets/outbound.mjs";
import { kitOf } from "./kit.mjs";

const KINDS = Object.freeze({ allow: "clean", ask: "contextual", deny: "anchored" });

const callOf = (request) => (request.class === "mcp" ? { kind: "mcp", input: request.fields ?? {} } : { kind: "bash", command: String(request.text ?? "") });

const verdictOf = (answer) => (answer.decision === "allow" ? { kind: KINDS.allow } : { kind: KINDS[answer.decision], reason: answer.reason });

export function createOutbound({ client, ports }) {
  if (typeof ports?.home !== "string") return undefined;
  return async (request) => {
    const kit = kitOf(ports);
    const cwd = typeof ports.cwd === "string" ? ports.cwd : process.cwd();
    const answer = await decideOutbound({
      client, hasUi: ports.hasUI === true, call: callOf(request), env: kit.env, cwd, masker: kit.masker, texts: kit.texts,
      block: { home: kit.home, atomic: kit.atomic }, startedAt: kit.startedAt, now: kit.now, deadlineMs: kit.deadlineMs, extraCheck: typeof ports.extraCheck === "function" ? ports.extraCheck : null,
    });
    return verdictOf(answer);
  };
}
