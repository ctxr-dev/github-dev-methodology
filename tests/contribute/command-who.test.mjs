import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/contribute.mjs";
import { SESSION_A } from "../worktrees/lib/env.mjs";
import { ISSUE_TEXT, sendWorld } from "./helpers/send-world.mjs";

function contextOf(world, extra) {
  const { deps } = world;
  return {
    home: world.home, accountHome: deps.accountHome, atomic: world.atomic, exec: deps.exec, env: deps.env, masker: world.masker, session: SESSION_A, now: () => world.clock.now,
    cwd: world.repo, assertSendable: deps.assertSendable, hide: deps.hide, upstream: world.upstream, installed: deps.installed, isTerminal: false, client: deps.client, ...extra,
  };
}

function homeVariable(t, value) {
  const saved = process.env.HOME;
  process.env.HOME = value;
  t.after(() => {
    if (saved === undefined) delete process.env.HOME;
    else process.env.HOME = saved;
  });
}

test("the checks learn the home path and the user name from the account database, and the HOME variable moves neither", async (t) => {
  const world = sendWorld(t);
  const seen = [];
  const checks = { ...world.fake.checks, contributePreview: async (call) => (seen.push(call.checks.who), { ok: false, lines: ["stopped"] }) };
  homeVariable(t, join(world.base, "elsewhere"));
  const file = join(world.base, "issue.json");
  writeFileSync(file, JSON.stringify(ISSUE_TEXT));
  await run(["send", "--issue-only", "--text-file", file], contextOf(world, { checks }));
  const account = userInfo();
  assert.deepEqual(seen, [{ home: account.homedir, user: account.username }]);
});
