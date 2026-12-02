import { failure, finalize, normalizeCall, requireContext } from "./decide-engine.mjs";
import { cannotCheck, mcpSendFindings, sendFindings } from "./send-class.mjs";
import { unwrap } from "./unwrap.mjs";

const UNREADABLE = new Set(["variable-command", "unresolved-carrier"]);

const unreadableFindings = (entries) => entries.filter((entry) => UNREADABLE.has(entry.code)).map((entry) => cannotCheck(entry.unit));

async function shellFindings(call, context) {
  if (typeof call.text !== "string") return [];
  const { units, unresolved } = unwrap(call.text, { cwd: context.cwd, ...context.ports });
  return [...unreadableFindings(unresolved), ...(await sendFindings(units, { ...context, units }))];
}

const JUDGES = { shell: shellFindings, mcp: mcpSendFindings, file: async () => [] };

export async function decideSecretsOnly(rawCall, rawContext) {
  const context = requireContext(rawContext);
  if (typeof context.outbound !== "function") return finalize([], context);
  try {
    const call = normalizeCall(rawCall);
    return finalize(await JUDGES[call.kind](call, context), context);
  } catch {
    return finalize([failure()], context);
  }
}
