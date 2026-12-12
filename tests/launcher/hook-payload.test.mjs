import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { DENIAL_REASON } from "../../plugins/calmer/skills/calmer/scripts/core/drift/hook-payload.mjs";
import { loadDriftState } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { CLIENTS, allLocks, hookWorld, payloadOf } from "./lib/hook-world.mjs";

const without = (payload, ...keys) => Object.fromEntries(Object.entries(payload).filter(([key]) => !keys.includes(key)));
const withoutCommand = (payload) => ({ ...payload, tool_input: {} });

function call(world, client, payload, ports = {}) {
  const { env } = world;
  const base = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs" };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports: { ...base, ...ports } });
}

const rowOf = (world, client) => Object.values(loadDriftState(world.env.home).state.groups).flatMap((group) => Object.entries(group.rows)).find(([id]) => id === `${client}.hook-payload`)?.[1];

for (const { client, session } of CLIENTS) {
  const whole = (world) => payloadOf(client, "git status", { cwd: world.worktree, session });

  test(`a ${client} payload without cwd is denied with the canary reason and breaks the hook-payload row`, async (t) => {
    const world = await hookWorld(t, { session });
    assert.deepEqual(await call(world, client, without(whole(world), "cwd")), { d: "deny", r: DENIAL_REASON });
    assert.equal(rowOf(world, client)?.severity, "broken");
  });

  test(`a ${client} shell payload without tool_input.command is denied with the canary reason and breaks the row`, async (t) => {
    const world = await hookWorld(t, { session });
    assert.deepEqual(await call(world, client, withoutCommand(whole(world))), { d: "deny", r: DENIAL_REASON });
    assert.match(rowOf(world, client)?.detail ?? "", /tool_input\.command/);
  });

  test(`a ${client} payload that holds cwd and the command is judged by the locks and leaves the row alone`, async (t) => {
    const world = await hookWorld(t, { session });
    assert.deepEqual(await call(world, client, whole(world)), { d: "allow" });
    assert.equal(rowOf(world, client), undefined);
  });

  if (client === "claude") {
    test("a Claude call of a read tool needs no command", async (t) => {
      const world = await hookWorld(t, { session });
      const payload = { ...whole(world), tool_name: "Read", tool_input: { file_path: `${world.worktree}/a.txt` } };
      assert.deepEqual(await call(world, client, payload), { d: "allow" });
      assert.equal(rowOf(world, client), undefined);
    });
  }

  test(`a ${client} payload without session_id is not denied by the canary, which reads only cwd and the command`, async (t) => {
    const world = await hookWorld(t, { session });
    const answer = await call(world, client, without(whole(world), "session_id", "hook_event_name"));
    assert.notEqual(answer.r, DENIAL_REASON);
    assert.equal(rowOf(world, client), undefined);
  });

  test(`with the guard switch on ${client} a payload without cwd is not denied by the canary`, async (t) => {
    const world = await hookWorld(t, { session });
    const switches = { guard: { active: true, until: "2099-01-01T00:00:00.000Z" }, secrets: { active: false, until: null } };
    const answer = await call(world, client, without(whole(world), "cwd"), { switches });
    assert.notEqual(answer.r, DENIAL_REASON);
    assert.equal(rowOf(world, client), undefined);
  });
}

test("an OMP call with no working folder is denied by the shared shape rule and breaks no payload row", async (t) => {
  const world = await hookWorld(t);
  const payload = without(payloadOf("claude", "git status", { cwd: world.worktree, session: CLIENTS[0].session }), "cwd");
  assert.deepEqual(await call(world, "omp", payload), { d: "deny", r: DENIAL_REASON });
  assert.equal(rowOf(world, "omp"), undefined);
});

test("the permissions of a scoped lock fall to ask after the canary broke the row of its client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  const client = "claude";
  await call(world, client, without(payloadOf(client, "git status", { cwd: world.worktree, session: CLIENTS[0].session }), "cwd"));
  const answer = await call(world, client, payloadOf(client, "git commit -m x", { cwd: world.worktree, session: CLIENTS[0].session }));
  assert.equal(answer.d, "ask", answer.r);
});
