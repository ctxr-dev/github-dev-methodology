import { runExplain } from "../core/config/cmd-explain.mjs";
import { runGuard } from "../core/config/cmd-guard.mjs";
import { runMove } from "../core/config/cmd-move.mjs";
import { runSet, runUnset } from "../core/config/cmd-set.mjs";
import { configContext } from "../core/config/context.mjs";
import { failureResult, usageResult } from "../core/config/failure.mjs";

export const meta = {
  description: "read and change Calmer settings",
  usage: "calmer config set|unset|explain|move|guard ...",
  surfaces: ["claude", "omp", "codex"],
  needs: [],
  canary: { args: ["explain", "tracker.kind"] },
};

const HANDLERS = Object.freeze({ set: runSet, unset: runUnset, explain: runExplain, move: runMove, guard: runGuard });

export async function run(args, ctx) {
  const [name, ...rest] = args;
  if (!Object.hasOwn(HANDLERS, name)) return usageResult(`usage: ${meta.usage}`);
  try {
    return await HANDLERS[name](rest, configContext(ctx));
  } catch (error) {
    return failureResult(error);
  }
}
