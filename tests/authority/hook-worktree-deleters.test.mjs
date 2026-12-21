import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, hookWorld, judgeCall } from "../launcher/lib/hook-world.mjs";

const OMP = Object.freeze({ client: "omp", session: Object.freeze({ client: "omp", id: "sess-O", agentKind: "main", parentId: null }) });
const ASKED = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

const DELETERS = (path) => [
  `rm -rf ${path}`, `grm -rf ${path}`, `srm -r ${path}`, `rmdir ${path}`, `grmdir ${path}`, `unlink ${path}`, `gunlink ${path}`,
  `shred -u ${path}`, `gshred -u ${path}`, `trash ${path}`, `rmtrash ${path}`, `gtrash put ${path}`, `gio trash ${path}`, `gio remove ${path}`,
  `find ${path} -delete`, `gfind ${path} -delete`,
  `mv ${path} /tmp/moved`, `gmv ${path} /tmp/moved`, `gio move ${path} /tmp/moved`, `gio rename ${path} moved`,
  `chmod -R 000 ${path}`, `gchmod -R 000 ${path}`, `chown -R root ${path}`, `gchown -R root ${path}`, `gchgrp -R wheel ${path}`,
];

for (const { client, session } of [...CLIENTS, OMP]) {
  test(`every deleter and mover of a leased worktree is judged, whatever its program is called, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of DELETERS(world.worktree)) {
      const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
      assert.equal(answer.d, ASKED[client], `${client}: ${call}: ${answer.r}`);
      assert.equal(ruleOf(answer), "worktree-removal", `${client}: ${call}: ${answer.r}`);
    }
  });
}
