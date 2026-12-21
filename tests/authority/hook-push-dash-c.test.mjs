import assert from "node:assert/strict";
import { test } from "node:test";
import { ASK_ANSWER, CLIENTS, hookWorld, judge } from "../launcher/lib/hook-world.mjs";

const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

for (const { client, session } of CLIENTS) {
  test(`D1240: git -C of the leased folder passes a scoped push from that folder and asks from the main checkout on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const command = `git -C ${world.worktree} push origin feat/x`;
    assert.deepEqual(await judge(world, client, command), { d: "allow" });
    const answer = await judge(world, client, command, { cwd: world.main });
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.equal(ruleOf(answer), "lock-push");
  });
}
