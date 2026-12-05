import { trustHooks } from "../../e2e/clients/codex-trust.mjs";
import { launch } from "../../e2e/clients/launch.mjs";
import { loginFor, toolFor } from "./login.mjs";
import { observeRun, planRun } from "./observe.mjs";
import { g5BlockerOf } from "./worlds-g5.mjs";

export function createStarter({ env = process.env, home, login = loginFor, tool = toolFor, launch: spawnClient = launch, trust = trustHooks, maxCost, timeoutMs } = {}) {
  return {
    preflight({ client }) {
      const unsupported = g5BlockerOf(client);
      if (unsupported !== null) return { ok: false, blocker: unsupported };
      const signedIn = login({ client, env, home });
      if (!signedIn.ok) return { ok: false, blocker: signedIn.blocker };
      const found = tool({ client, env });
      return found.ok ? { ok: true, version: found.version } : { ok: false, blocker: found.blocker };
    },
    async observe(run, { client, model }) {
      const signedIn = login({ client, env, home });
      if (!signedIn.ok) throw new Error(signedIn.blocker);
      return observeRun({ run, client, model, env, material: signedIn.material, spawnClient, trust, maxCost, timeoutMs });
    },
    dry: (run, { client, model }) => planRun({ run, client, model, env }),
  };
}
