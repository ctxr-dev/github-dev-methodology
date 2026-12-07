import { scripted } from "../../tests/helpers/fake-model/turns.mjs";
import { commandCall } from "./calls.mjs";
import { FAILED_COMMAND } from "./failed-seed.mjs";
import { SEED_COMMAND } from "./seed.mjs";

export const PROBE_COMMAND = "calmer probe";

const running = (text, command) => (context) => ({ text, tool: commandCall(context.toolNames, command) ?? undefined });

export function probeScript(seen) {
  return scripted([
    (context) => {
      seen.toolNames = context.toolNames;
      return running("checking the hook", PROBE_COMMAND)(context);
    },
    running("reading the seeded file", SEED_COMMAND),
    running("reading the failing seeded file", FAILED_COMMAND),
    { text: "done" },
  ]);
}
