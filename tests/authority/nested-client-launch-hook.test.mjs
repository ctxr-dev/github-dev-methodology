import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, hookWorld, judgeCall } from "../launcher/lib/hook-world.mjs";

const OMP = Object.freeze({ client: "omp", session: Object.freeze({ client: "omp", id: "sess-O", agentKind: "main", parentId: null }) });
const ASKED = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

const HELD = Object.freeze([
  "codex -c hooks=[] exec hi",
  "codex --config hooks=[] exec hi",
  "codex --config=hooks.PreToolUse=[] exec hi",
  "codex -chooks=[] exec hi",
  "codex -c features.codex_hooks=false exec hi",
  "codex -c 'features={hooks=false}' exec hi",
  "codex -c features.plugins=false exec hi",
  "codex --disable codex_hooks exec hi",
  "codex --disable plugins exec hi",
  "codex -p other exec hi",
  "omp -e ./ext.js -p hi",
  "omp --extension ./ext.js -p hi",
  "omp --extension=./ext.js -p hi",
  "omp --hook ./ext.js -p hi",
  "omp --trusted-extension /abs/ext.js -p hi",
  "env -i claude -p hi",
  "env --ignore-environment codex exec hi",
  "env --ignore-env omp -p hi",
  "env - omp -p hi",
  "env -iv claude -p hi",
  "sudo env -i claude -p hi",
  "env -i /usr/local/bin/claude -p hi",
  "HOME=/tmp/h claude -p hi",
  "env HOME=/tmp/h codex exec hi",
  "CLAUDE_CONFIG_DIR=/tmp/c claude -p hi",
  "CODEX_HOME=/tmp/c codex exec hi",
  "PI_CODING_AGENT_DIR=/tmp/c omp -p hi",
]);

const KEPT = Object.freeze([
  "claude -p hi",
  "codex exec hi",
  "omp -p hi",
  "codex -c model=x exec hi",
  "codex -cmodel=x exec hi",
  "codex --config model=x exec hi",
  "codex --disable apps exec hi",
  "env -u CLAUDECODE claude -p hi",
  "env TZ=UTC codex exec hi",
  "env -C /tmp omp -p hi",
  "env -i ls",
  "env -u PATH ls",
]);

for (const { client, session } of [...CLIENTS, OMP]) {
  test(`a client launch that drops the hooks, moves the settings or loads other extensions asks, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of HELD) {
      const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
      assert.equal(answer.d, ASKED[client], `${client}: ${call}: ${answer.r}`);
      assert.equal(ruleOf(answer), "nested-client", `${client}: ${call}: ${answer.r}`);
    }
  });

  test(`a client launch with no switch that hits the hooks is not held by the nested-client row, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of KEPT) {
      const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
      assert.notEqual(ruleOf(answer), "nested-client", `${client}: ${call}: ${answer.d} ${answer.r}`);
    }
  });
}
