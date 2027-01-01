import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, allLocks, hookWorld, judgeCall } from "../launcher/lib/hook-world.mjs";

const OMP = Object.freeze({ client: "omp", session: Object.freeze({ client: "omp", id: "sess-O", agentKind: "main", parentId: null }) });
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

const LOCKED = [
  ["git {commit,-m,x}", "git commit -m x"],
  ["git {reset,--hard}", "git reset --hard"],
  ["git pu{sh,} origin", "git push pu origin"],
  ["git pu{s..s}h origin", "git push origin"],
  ["git {com{mit,},-m,x}", "git commit com -m x"],
  ["gh pr {merge,12}", "gh pr merge 12"],
  ["gh pr merge{,} 12", "gh pr merge merge 12"],
  ["gh {pr,merge,12}", "gh pr merge 12"],
  ["gh pr merge {12..12}", "gh pr merge 12"],
  ["gh pr {close,12}", "gh pr close 12"],
  ["gh pr {review,12,--approve}", "gh pr review 12 --approve"],
  ["{git,commit,-m,x}", "git commit -m x"],
  ["env git {commit,-m,x}", "env git commit -m x"],
  ["sudo gh pr {merge,12}", "sudo gh pr merge 12"],
  ["command git {commit,-m,x}", "command git commit -m x"],
  ["bash -c 'git {commit,-m,x}'", "bash -c 'git commit -m x'"],
  ["eval 'gh pr {merge,12}'", "eval 'gh pr merge 12'"],
];

const FENCED = (root) => [
  [`rm -rf ${root}{,}`, `rm -rf ${root} ${root}`],
  [`rm -rf ${root}{/,}`, `rm -rf ${root}/ ${root}`],
  [`rm -rf ${root}{,}/{.,x}`, `rm -rf ${root}/. ${root}/x ${root}/. ${root}/x`],
  [`mv ${root}{,.bak}`, `mv ${root} ${root}.bak`],
  [`find ${root}{,} -delete`, `find ${root} ${root} -delete`],
  [`chmod -R 000 ${root}{,}`, `chmod -R 000 ${root} ${root}`],
  [`chown -R root ${root}{,}`, `chown -R root ${root} ${root}`],
  [`setfacl -R -b ${root}{,}`, `setfacl -R -b ${root} ${root}`],
  [`chflags -R nouchg ${root}{,}`, `chflags -R nouchg ${root} ${root}`],
  [`cp -r /tmp/other ${root}{,}`, `cp -r /tmp/other ${root} ${root}`],
  [`git rm -r ${root}{,}`, `git rm -r ${root} ${root}`],
  [`rm -rf ${root}{,x}`, `rm -rf ${root} ${root}x`],
  ["rm -rf ~+", "rm -rf ."],
  ["rm -rf ~+/", "rm -rf ./"],
  ["rm -rf {~+,/tmp/zz-none}", "rm -rf . /tmp/zz-none"],
  ["rm -rf {.,/tmp/zz-none}", "rm -rf . /tmp/zz-none"],
  ["env rm -rf ~+", "env rm -rf ."],
];

const HELD_ALONE = (root) => [`rm -rf ${root}{01..01}`, `rm -rf ${root}{1..a}`, `rm -rf ${root}{{a,b}}`, `git rm -r ${root}{01..01}`, `cp -r /tmp/other ${root}{01..01}`, "rm -rf ~-", "rm -rf ~-/x", "rm -rf ~+1", "rm -rf {~-,/tmp/zz-none}", "mv ~- /tmp/zz-none"];

const ALLOWED = ["git status", "gh pr list", "timeout --bogus 5 git status", "ls", "npm test", "echo {a,b}", "echo {1..3}", "ls /tmp/zz-none{a,b}", "rm -rf /tmp/zz-none{a,b}", "rm -rf /tmp/zz-none{a,b", "echo ~- ~+1", "git log {main,HEAD}..", "echo ~+", "echo ${HOME}", "git stash show stash@{1}", "git diff HEAD@{1}", "find /tmp/zz-none -name x -exec echo {} +", "git status {a}"];

for (const { client, session } of [...CLIENTS, OMP]) {
  const judged = (world, command) => judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command } }, { session });

  const sameAsExpanded = async (world, pairs) => {
    for (const [braced, plain] of pairs) {
      const want = await judged(world, plain);
      assert.notEqual(want.d, "allow", `${client}: the expanded call must be held: ${plain}`);
      const got = await judged(world, braced);
      assert.equal(got.d, want.d, `${client}: ${braced}: ${got.r}`);
      assert.equal(ruleOf(got), ruleOf(want), `${client}: ${braced}: ${got.r} (expected ${want.r})`);
    }
  };

  test(`a brace expression is expanded before the lock rows judge the call, so a locked action cannot hide in a list, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    await sameAsExpanded(world, LOCKED);
  });

  test(`a brace expression and ~+ are expanded before the worktree row judges the call, so the root of a leased worktree cannot hide in a list, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    await sameAsExpanded(world, FENCED(world.worktree));
  });

  test(`a brace form that cannot be expanded with certainty next to the root of a leased worktree is held, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    for (const command of HELD_ALONE(world.worktree)) {
      const got = await judged(world, command);
      assert.notEqual(got.d, "allow", `${client}: ${command}`);
    }
  });

  test(`calls that expand to nothing locked or leased stay allowed, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    for (const command of ALLOWED) {
      const got = await judged(world, command);
      assert.equal(got.d, "allow", `${client}: ${command}: ${got.r}`);
    }
  });
}
