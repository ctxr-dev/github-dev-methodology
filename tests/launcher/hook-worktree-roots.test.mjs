import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { ASK_ANSWER, CLIENTS, SESSION_B, hookWorld, judge } from "./lib/hook-world.mjs";

const OTHER_SESSION = Object.freeze({ claude: SESSION_B, codex: Object.freeze({ client: "codex", id: "sess-D", agentKind: "main", parentId: null }) });
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;
const removals = (path) => [`rm -rf ${path}`, `rm -r ${path}/`, `rmdir ${path}`, `find ${path} -delete`, `git worktree remove ${path}`];
const UNREADABLE = Object.freeze({
  get leased() {
    throw new Error("the roots cannot be read");
  },
  main: null,
});

function assertAsks(answer, client, call) {
  assert.equal(answer.d, ASK_ANSWER[client], `${client}: ${call}: ${answer.r}`);
  assert.equal(ruleOf(answer), "worktree-removal", `${client}: ${call}: ${answer.r}`);
}

for (const { client, session } of CLIENTS) {
  test(`the real hook asks before the leased worktree is removed, however the removal is written, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const tilde = `~/${relative(homedir(), world.worktree)}`;
    for (const call of [...removals(world.worktree), "rm -rf .", ...removals(tilde)]) assertAsks(await judge(world, client, call), client, call);
  });

  test(`the real hook asks before the root of the main checkout is deleted on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of [`rm -rf ${world.main}`, `rmdir ${world.main}`, `find ${world.main} -delete`]) assertAsks(await judge(world, client, call), client, call);
  });

  test(`the real hook asks before a worktree that another session leases is removed on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of removals(world.worktree)) assertAsks(await judge(world, client, call, { session: OTHER_SESSION[client] }), client, call);
  });

  test(`a folder below a root, a folder that no lease names and a read pass on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const calls = ["rm -rf node_modules", `rm -rf ${join(world.worktree, "node_modules")}`, `rm -rf ${join(world.env.home, "elsewhere")}`, "git worktree list", "ls"];
    for (const call of calls) assert.equal((await judge(world, client, call)).d, "allow", `${client}: ${call}`);
  });

  test(`roots that cannot be read never let a call pass, whatever the call is, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of ["rm -rf node_modules", "git worktree remove ../x", "ls"]) {
      const answer = await judge(world, client, call, { ports: { worktreeRoots: UNREADABLE } });
      assert.notEqual(answer.d, "allow", `${client}: ${call}`);
      assert.equal(ruleOf(answer), "decide-error", `${client}: ${call}: ${answer.r}`);
    }
  });

  test(`a removal aimed at the main checkout from inside it asks on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of ["rm -rf .", "find . -delete", "rmdir ."]) assertAsks(await judge(world, client, call, { cwd: world.main }), client, call);
  });
}
