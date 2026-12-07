import { contributionPush } from "./contribute-push.mjs";
import { contributeFactsOf } from "./decide-defaults.mjs";
import { failure, finalize, normalizeCall, requireContext } from "./decide-engine.mjs";
import { cannotCheck, mcpSendFindings, sendFindings } from "./send-class.mjs";
import { unwrap } from "./unwrap.mjs";

const UNREADABLE = new Set(["variable-command", "unresolved-carrier"]);

const unreadableFindings = (entries) => entries.filter((entry) => UNREADABLE.has(entry.code)).map((entry) => cannotCheck(entry.unit));

const unwrapped = (call, context) => unwrap(call.text, { cwd: context.cwd, ...context.ports });

function pushFindings(units, context) {
  const judged = { ...context, contributeFacts: contributeFactsOf(context, context.calmerHome ?? context.protectedFacts?.calmerHome) };
  return units.flatMap((unit) => {
    const found = contributionPush(unit, judged);
    return found === null ? [] : [{ ...found, unit: unit.id }];
  });
}

async function shellFindings(call, context) {
  if (typeof call.text !== "string") return [];
  const { units, unresolved } = unwrapped(call, context);
  return [...pushFindings(units, context), ...unreadableFindings(unresolved), ...(await sendFindings(units, { ...context, units }))];
}

const JUDGES = { shell: shellFindings, mcp: mcpSendFindings, file: async () => [] };

async function unscannedFindings(rawCall, context) {
  try {
    const call = normalizeCall(rawCall);
    return call.kind === "shell" && typeof call.text === "string" ? pushFindings(unwrapped(call, context).units, context) : [];
  } catch {
    return [];
  }
}

export async function decideSecretsOnly(rawCall, rawContext) {
  const context = requireContext(rawContext);
  if (typeof context.outbound !== "function") return finalize(await unscannedFindings(rawCall, context), context);
  try {
    const call = normalizeCall(rawCall);
    return finalize(await JUDGES[call.kind](call, context), context);
  } catch {
    return finalize([failure()], context);
  }
}
