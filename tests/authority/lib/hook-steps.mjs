import { runHook } from "../../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { pathJudgmentsSpent } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/protected-kit.mjs";
import { scanStepsSpent, scanTrips } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/scan-budget.mjs";
import { masker } from "../../launcher/lib/secret-env.mjs";

const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };

export function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: "sess-1", cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

export async function measured(world, client, command) {
  const stepsBefore = scanStepsSpent();
  const tripsBefore = scanTrips();
  const judgedBefore = pathJudgmentsSpent();
  const answer = await answerOf(world, client, command);
  return { answer, steps: scanStepsSpent() - stepsBefore, trips: scanTrips() - tripsBefore, judgments: pathJudgmentsSpent() - judgedBefore, length: command.length };
}

export const shown = (answer) => JSON.stringify(answer).slice(0, 120);
