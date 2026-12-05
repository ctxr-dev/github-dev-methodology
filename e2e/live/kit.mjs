import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { createTransport } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { createWorkItems } from "../../plugins/calmer/skills/calmer/scripts/providers/github/work-items.mjs";
import { SANDBOX_IDENTITY } from "./identity.mjs";

const scheduler = Object.freeze({ run: async (_spec, execute) => ({ ...(await execute()), attempts: 1 }) });
const unmasked = async () => {};

export function sandboxTransport(gh) {
  const exec = Object.freeze({ run: (_tool, args, options = {}) => gh(args, options.input === undefined ? {} : { input: options.input }) });
  return createTransport({ exec, scheduler, assertSendable: unmasked });
}

export const sandboxStore = (gh, login = null) => createWorkItems({ transport: sandboxTransport(gh), identity: SANDBOX_IDENTITY, login });

export const sandboxHost = (gh) => createChangeHost({ transport: sandboxTransport(gh), identity: SANDBOX_IDENTITY });

export function checker() {
  const checks = [];
  const check = (name, ok, detail) => {
    checks.push(ok || detail === undefined ? { name, ok: Boolean(ok) } : { name, ok: false, detail: String(detail) });
  };
  return { checks, check };
}

export async function runSteps(flow) {
  const { checks, check } = checker();
  try {
    await flow(check);
  } catch (error) {
    check("every step of the scenario ran", false, String(error.message).split("\n")[0].slice(0, 240));
  }
  return { checks };
}
