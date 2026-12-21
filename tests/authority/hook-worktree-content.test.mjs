import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, hookWorld, judgeCall } from "../launcher/lib/hook-world.mjs";

const OMP = Object.freeze({ client: "omp", session: Object.freeze({ client: "omp", id: "sess-O", agentKind: "main", parentId: null }) });
const ASKED = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

const HELD = (root) => [
  `setfacl -R -b ${root}`, `setfacl -R -m u::--- ${root}`, `setfacl --recursive -b ${root}`, `chflags -R nouchg ${root}`, `chflags -Rv hidden ${root}`,
  `git -C ${root} rm -r .`, `git -C ${root} rm -rf .`, `git -C ${root} rm -r -- .`, `git rm -r .`, `git rm -r ${root}`,
  `cp -r /tmp/other ${root}`, `cp -R /tmp/other ${root}/`, `cp -a /tmp/other/. ${root}`, `cp -rT /tmp/other ${root}`, `cp --recursive /tmp/other ${root}`,
  `cp -r -t ${root} /tmp/other`, `cp -rt ${root} /tmp/other`, `cp --target-directory=${root} -r /tmp/other`, `cp -r /tmp/other .`, `gcp -r /tmp/other ${root}`,
];

const KEPT = (root) => [
  `setfacl -R -b ${root}/sub`, `setfacl -m u::rwx ${root}`, `chflags -R nouchg ${root}/sub`, `chflags nouchg ${root}`,
  `git rm -r node_modules`, `git -C ${root} rm -r --cached .`, `git -C ${root} rm -rn .`, `git -C ${root} rm file.txt`, `git -C ${root}/sub rm -r .`,
  `cp -r ${root} /tmp/backup`, `cp -r /tmp/other ${root}/sub`, `cp file.txt ${root}`, `cp -t /tmp/out -r ${root}`, `cp -r /tmp/other /tmp/dest`,
  `truncate -s 0 ${root}/file.txt`, `: > ${root}/file.txt`, `rm -rf ${root}/node_modules`,
];

for (const { client, session } of [...CLIENTS, OMP]) {
  test(`a recursive ACL or flag change, a recursive git rm and a recursive copy over the root of a leased worktree are judged, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of HELD(world.worktree)) {
      const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
      assert.equal(answer.d, ASKED[client], `${client}: ${call}: ${answer.r}`);
      assert.equal(ruleOf(answer), "worktree-removal", `${client}: ${call}: ${answer.r}`);
    }
  });

  test(`the same calls below the root, a copy that reads the root, truncate and a redirection are not judged as a removal, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of KEPT(world.worktree)) {
      const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
      assert.notEqual(ruleOf(answer), "worktree-removal", `${client}: ${call}: ${answer.d} ${answer.r}`);
    }
  });
}
