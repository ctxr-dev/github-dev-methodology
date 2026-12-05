import { SESSION_A } from "../../worktrees/lib/env.mjs";

export function commandContext(world, extra = {}) {
  const { deps } = world;
  return {
    home: world.home, accountHome: deps.accountHome, atomic: world.atomic, exec: deps.exec, env: deps.env, masker: world.masker, session: SESSION_A, now: () => world.clock.now,
    cwd: world.repo, assertSendable: deps.assertSendable, who: deps.who, hide: deps.hide, upstream: world.upstream, checks: world.fake.checks, installed: deps.installed,
    isTerminal: false, client: deps.client, ...extra,
  };
}

export const linesOf = (result) => result.lines.join("\n");
