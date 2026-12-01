import { isReadTool, stageOneText } from "./calls.js";
import { stage1 } from "./stage1.generated.mjs";

const BROKEN_AT_LOAD = "Calmer's hook failed to load: shell calls that its fallback list matches are blocked. Run `calmer doctor` in a terminal.";

export function stageOneVerdict(event) {
  if (isReadTool(event?.toolName)) return undefined;
  const text = stageOneText(event);
  if (text === null) return undefined;
  const verdict = stage1({ tool: "shell", text });
  return verdict === null ? undefined : { block: true, reason: verdict.reason };
}

function notifyBroken(ctx) {
  try {
    if (ctx?.hasUI === true) ctx.ui.notify(BROKEN_AT_LOAD, "error");
  } catch {
    return;
  }
}

const recordFailure = () => import("./failure.js").then((module) => module.recordLoadFailure()).catch(() => undefined);

export function createExtension({ loadStageTwo, onLoadFailure = recordFailure, commandsUrl }) {
  const state = { stageTwo: null, loading: null };

  function load() {
    if (state.loading === null) {
      state.loading = Promise.resolve()
        .then(() => loadStageTwo({ fallback: stageOneVerdict }))
        .then((stageTwo) => {
          state.stageTwo = stageTwo;
        }, onLoadFailure);
    }
    return state.loading;
  }

  return function calmerExtension(pi) {
    pi.on("tool_call", (event, ctx) => (state.stageTwo === null ? stageOneVerdict(event) : state.stageTwo.toolCall(event, ctx)));
    pi.on("tool_result", (event, ctx) => state.stageTwo?.toolResult(event, ctx));
    pi.on("session_start", async (event, ctx) => {
      await load();
      if (state.stageTwo === null) notifyBroken(ctx);
      else await state.stageTwo.sessionStart(event, ctx, pi);
      return undefined;
    });
    pi.on("input", (event, ctx) => state.stageTwo?.input(event, ctx, pi));
    const registered = import("./slash.js").then((module) => module.registerSlashCommands(pi, { commandsUrl })).catch(() => undefined);
    return Promise.all([load(), registered]).then(() => undefined);
  };
}

export default createExtension({ loadStageTwo: (options) => import("./stage2.js").then((module) => module.start(options)) });
