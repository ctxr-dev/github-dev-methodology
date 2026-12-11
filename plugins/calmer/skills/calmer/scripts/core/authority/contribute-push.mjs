import { pushTransport } from "./patterns-git.mjs";
import { gitReadings, valueOf } from "./rows-kit.mjs";

export const CONTRIBUTE_PUSH_REASON = "plain-push: a push from a clone that Calmer keeps for a contribution is not made with plain git, because only the preview shows what is sent. Run `calmer contribute send --apply <id>` yourself in a terminal.";

const EXPANDS = /[$`~]/;
const cannotRead = (word) => word.unreadable === true || EXPANDS.test(valueOf(word));

function pushesContribution(command, context) {
  const { dirs } = command.global;
  if (dirs.some(cannotRead)) return context.contributeFacts([]).anyClone;
  const facts = context.contributeFacts(dirs.map(valueOf));
  return facts.managedClone || facts.targetsFork(command.operands.map(valueOf));
}

export function contributionPush(unit, context) {
  if (typeof context.contributeFacts !== "function") return null;
  for (const { command } of gitReadings(unit)) {
    if (!pushTransport(command)) continue;
    let hit;
    try {
      hit = pushesContribution(command, context);
    } catch {
      hit = true;
    }
    if (hit) return { decision: "deny", rule: "plain-push", reason: CONTRIBUTE_PUSH_REASON, mapped: true };
  }
  return null;
}
