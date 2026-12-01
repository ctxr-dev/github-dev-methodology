import { kitOf } from "./kit.mjs";
import { judgePush } from "./push.mjs";
import { judgeWrite } from "./write-guard.mjs";

const cannotAsk = (client, call) => client === "codex" || (client === "omp" && call.hasUI !== true);

export async function judgeSecrets({ client, payload, call, ports }) {
  const kit = kitOf(ports);
  if (kit === null) return null;
  const found = judgeWrite({ call, payload, read: ports.readFile }) ?? (await judgePush({ call, kit, ports }));
  if (found === null) return null;
  return found.d === "ask" && cannotAsk(client, call) ? { d: "deny", r: found.r } : found;
}
