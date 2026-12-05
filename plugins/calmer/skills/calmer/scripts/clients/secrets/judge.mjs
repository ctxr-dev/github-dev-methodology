import { askOutcome } from "../../core/authority/lock-matrix.mjs";
import { terminalReason } from "../../core/authority/lock-reasons.mjs";
import { kitOf } from "./kit.mjs";
import { judgePush } from "./push.mjs";
import { judgeWrite } from "./write-guard.mjs";

export async function judgeSecrets({ client, payload, call, ports }) {
  const kit = kitOf(ports);
  if (kit === null) return null;
  const found = judgeWrite({ call, payload, read: ports.readFile }) ?? (await judgePush({ call, kit, ports }));
  if (found === null || found.d !== "ask") return found;
  const outcome = askOutcome(client, { mode: call.mode, hasUI: call.hasUI });
  if (outcome === "ask") return { d: "ask", r: found.r };
  return { d: "deny", r: terminalReason(found.rule, found.label, outcome) };
}
