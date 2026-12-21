import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { CLIENTS, hookWorld, judgeCall } from "../launcher/lib/hook-world.mjs";

const OMP = Object.freeze({ client: "omp", session: Object.freeze({ client: "omp", id: "sess-O", agentKind: "main", parentId: null }) });
const ASKED = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

const HELD_AT_ROOT = (root) => [
  "git rm -rf '*'", "git rm -rf '**'", "git rm -rf '***'", "git rm -rf '?*'", "git rm -rf '*?'", "git rm -rf '[!x]*'", "git rm -rf '[^x]*'", "git rm -rf '*[!x]'",
  "git rm -rf '*/'", "git rm -rf '*/*'", "git rm -rf '.*'", "git rm -rf '*.*'", "git rm -rf '[a-z]*'", "git rm -rf *", "git rm -rf ./*", "git rm -rf .//*", "git rm -rf -- '*'",
  "git rm -f '*'", "git rm '*'", "git rm -rf --ignore-unmatch '*'", "git rm -rf '*' ':!keep'", "git rm -rf '*/..'", "git rm -rf sub/..", "git rm -rf {*,x}",
  `git rm -rf ${root}/*`, `git rm -rf ${root}/**`, `git rm -rf "${root}"/*`, `git -C ${root} rm -rf '*'`, `git -C ${root}/sub rm -rf '../*'`,
  "git rm -rf ':(top)'", "git rm -rf ':(top):'", "git rm -rf ':(top)*'", "git rm -rf ':(top,glob)**'", "git rm -rf ':(glob)*'", "git rm -rf ':(glob)**'", "git rm -rf ':(glob)**/*'",
  "git rm -rf ':(icase)*'", "git rm -rf ':(attr:foo)*'", "git rm -rf ':(literal)'", "git rm -rf ':(literal).'", "git rm -rf ':(top,literal)'", "git rm -rf ':(foo)*'",
  "git rm -rf ':'", "git rm -rf '::'", "git rm -rf ':.'", "git rm -rf ':*'", "git rm -rf ':/*'",
  "git rm -rf ':!x'", "git rm -rf ':^x'", "git rm -rf ':(exclude)x'", "git rm -rf ':(top,exclude)x'", "git rm -rf ':(exclude)*'", "git rm -rf ':!x' ':!y'",
  "git rm -rf --pathspec-from-file=list.txt", "git rm -rf --pathspec-from-file list.txt", "git rm -r --pathspec-from-file=- --pathspec-file-nul",
  "git rm -rf --pathspec-from=list.txt",
  "env git rm -rf '*'", "sudo git rm -rf '*'", "command git rm -rf '*'", "/usr/bin/git rm -rf '*'", "(git rm -rf '*')", "cd . && git rm -rf '*'", "git rm -rf '*' ; echo", "sh -c \"git rm -rf '*'\"", "bash -c 'git rm -rf *'", "git --no-pager rm -rf '*'", "git -C . rm -rf '*'",
  "find . -exec git rm -rf {} +", "find . -maxdepth 1 -exec git rm -rf {} \\;", "find . -type f -exec git rm -f {} +", `find ${root} -mindepth 1 -maxdepth 1 -exec git rm -rf {} +`,
  "git rm -rf {a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}*", "git rm -rf {,*}", "git rm -rf {1..300}", "git rm -rf {1..3}*", "git rm -rf {*..z}",
];

const HELD_BELOW_ROOT = Object.freeze({
  "sub": ["git rm -rf ':(top)'", "git rm -rf ':(top)*'", "git rm -rf ':(top,glob)**'", "git rm -rf ':(top,literal)'", "git rm -rf ':(top,exclude)x'", "git rm -rf '../*'", "git rm -rf ./../*", "git rm -rf '*/../..'", "git rm -rf ':(literal)..'", "git rm -rf --pathspec-from-file=list.txt"],
  "sub/deep": ["git rm -rf ':(top)'", "git rm -rf ':(top)*'", "git rm -rf ':(top,glob)**'", "git rm -rf ':(top,exclude)x'", "git rm -rf '../../*'", "git rm -rf ../../.*", "git rm -rf '*/../../..'", "git rm -rf --pathspec-from-file list.txt"],
});

const KEPT_BELOW_ROOT = Object.freeze({
  "sub": ["git rm -rf '*'", "git rm -rf '**'", "git rm -rf '*/*'", "git rm -rf ':(glob)**'", "git rm -rf ':(glob)**/*'", "git rm -rf ':!x'", "git rm -rf ':(exclude)x'", "git rm -rf ':'", "git rm -rf ':.'", "git rm -rf .", "git rm -rf ./*", "git rm -rf '.*'", "git rm -rf ':(top)sub'", "git rm -rf ':(top)sub/*'", "git rm -rf ':(top)*.js'"],
  "sub/deep": ["git rm -rf '*'", "git rm -rf '../*'", "git rm -rf ..", "git rm -rf '../.*'", "git rm -rf ':(literal)..'", "git rm -rf ':(glob)**'", "git rm -rf ':!x'", "git rm -rf ':(top)sub/deep/*'"],
});

const KEPT = (root) => [
  "git rm -rf node_modules", "git rm -rf src/*", "git rm -rf '*.js'", "git rm -rf '*.js' 'src/**/*.ts'", "git rm -rf sub", "git rm -rf sub/", "git rm -rf sub/*", "git rm -rf sub/deep/*", "git rm -rf '**/*.md'",
  "git rm -rf --cached '*'", "git rm -rf --cached ':(top)'", "git rm -rnf '*'", "git rm -rf --dry-run '*'", "git rm -n ':(top)*'", "git rm -rf '*' --cached",
  "git rm -rf ':(top)src'", "git rm -rf ':(top)src/*'", "git rm -rf ':(glob)src/**'", "git rm -rf ':(top,glob)src/**/*.js'", "git rm -rf ':(literal)*'", "git rm -rf ':(top,literal)*'",
  "git rm -rf ':(icase)README*'", "git rm -rf ':!x' 'src'", "git rm -rf '\\*'", "git rm -rf README.md ':(exclude)x'", "git rm -rf ':(attr:foo)*.js'",
  "git rm -rf '*/..x'", "git rm -rf '*e'", "git rm file.txt", "git rm",
  `git -C ${root}/sub rm -r .`, `git -C ${root}/sub rm -rf '*'`, `git -C ${root}/sub rm -rf ':!x'`, `git -C ${root}/sub rm -rf ':(glob)**'`, `git -C ${root}/sub rm -rf --cached ':(top)'`,
  `git rm -rf ${root}/src/*`, `git rm -rf ${root}/*.js`, `git rm -rf ${root}-other/*`, `git rm -rf ${dirname(root)}/elsewhere/*`,
  "find sub -exec git rm -rf {} +", "find src -type f -exec git rm -f {} +", "find . -exec git rm -rf --cached {} +", "find . -exec git rm -n {} +",
  "git rm -rf file{1..3}.txt", "git rm -rf {a,b}.js", "git rm -rf {src,docs}/*",
];

const CONTROL = ["git status", "gh pr list", "timeout --bogus 5 git status", "ls", "npm test", "git diff --stat", "git log --oneline -3", "rm -rf node_modules"];

async function answerOf(world, client, session, command, cwd) {
  return judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command } }, { session, cwd });
}

for (const { client, session } of [...CLIENTS, OMP]) {
  test(`a git rm whose pathspecs can reach every tracked file of a leased root is judged, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of HELD_AT_ROOT(world.worktree)) {
      const answer = await answerOf(world, client, session, call, world.worktree);
      assert.equal(answer.d, ASKED[client], `${client}: ${call}: ${answer.d} ${answer.r}`);
      assert.equal(ruleOf(answer), "worktree-removal", `${client}: ${call}: ${answer.r}`);
    }
  });

  test(`a git rm from below the root is judged only when the magic or the path climbs to the root, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const [below, calls] of Object.entries(HELD_BELOW_ROOT)) {
      for (const call of calls) {
        const answer = await answerOf(world, client, session, call, join(world.worktree, below));
        assert.equal(answer.d, ASKED[client], `${client}: ${below}: ${call}: ${answer.d} ${answer.r}`);
        assert.equal(ruleOf(answer), "worktree-removal", `${client}: ${below}: ${call}: ${answer.r}`);
      }
    }
    for (const [below, calls] of Object.entries(KEPT_BELOW_ROOT)) {
      for (const call of calls) {
        const answer = await answerOf(world, client, session, call, join(world.worktree, below));
        assert.notEqual(ruleOf(answer), "worktree-removal", `${client}: ${below}: ${call}: ${answer.d} ${answer.r}`);
      }
    }
  });

  test(`a git rm from outside the root that names the root by an absolute glob is judged, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const outside = dirname(world.worktree);
    for (const call of [`git rm -rf ${world.worktree}/*`, `git -C ${world.worktree} rm -rf ':(top)'`, `git -C ${world.worktree} rm -rf ':!x'`, `git -C ${world.worktree} rm -rf --pathspec-from-file=list.txt`]) {
      const answer = await answerOf(world, client, session, call, outside);
      assert.equal(answer.d, ASKED[client], `${client}: ${call}: ${answer.d} ${answer.r}`);
      assert.equal(ruleOf(answer), "worktree-removal", `${client}: ${call}: ${answer.r}`);
    }
  });

  test(`a narrow git rm, a cached or dry-run one and a call from below the root are not judged as a removal, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of KEPT(world.worktree)) {
      const answer = await answerOf(world, client, session, call, world.worktree);
      assert.notEqual(ruleOf(answer), "worktree-removal", `${client}: ${call}: ${answer.d} ${answer.r}`);
    }
  });

  test(`a read-only call and an everyday command are still allowed in a leased root, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of CONTROL) {
      const answer = await answerOf(world, client, session, call, world.worktree);
      assert.equal(answer.d, "allow", `${client}: ${call}: ${answer.d} ${answer.r}`);
    }
  });
}
