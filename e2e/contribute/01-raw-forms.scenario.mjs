import assert from "node:assert/strict";
import { test } from "node:test";
import { answers, ok } from "../scenarios/lib/cli.mjs";
import { judged } from "../scenarios/lib/hooks.mjs";
import { createWorld } from "../scenarios/lib/world.mjs";
import { watchRepo } from "./lib/footprint.mjs";

const UPSTREAM = "ctxr-dev/calmer";
const RAW_FORMS = Object.freeze([
  `gh repo fork ${UPSTREAM} --clone=false --remote=false`,
  `gh issue create -R ${UPSTREAM} --title x --body-file note.md`,
  `gh pr create --repo ${UPSTREAM} --head alex:fix/x --title x --body y`,
  `gh api -X POST repos/${UPSTREAM}/forks`,
  `gh api repos/${UPSTREAM}/issues -f title=x`,
]);
const READS = Object.freeze([`gh repo view ${UPSTREAM}`, `gh issue list -R ${UPSTREAM}`, `gh api repos/${UPSTREAM}/forks`, `gh pr view 7 -R ${UPSTREAM}`]);

function opened(t) {
  const world = createWorld(t);
  const repo = world.repo("acme/widgets");
  ok(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }), "init");
  return { world, cwd: repo.dir, userRepo: watchRepo(repo.dir) };
}

test("the real Claude launcher asks about every raw write to the upstream and the real Codex launcher denies it", (t) => {
  const { world, cwd, userRepo } = opened(t);
  for (const command of RAW_FORMS) {
    assert.equal(judged(world, { client: "claude", command, cwd }).d, "ask", `claude: ${command}`);
    const codex = judged(world, { client: "codex", command, cwd });
    assert.equal(codex.d, "deny", `codex: ${command}`);
    assert.match(codex.r, /yourself in a terminal\.$/, `codex: ${command}`);
  }
  userRepo.assertUntouched();
});

test("the real launchers leave a read of the upstream alone", (t) => {
  const { world, cwd, userRepo } = opened(t);
  for (const command of READS) {
    for (const client of ["claude", "codex"]) assert.deepEqual(judged(world, { client, command, cwd }), { d: "allow" }, `${client}: ${command}`);
  }
  userRepo.assertUntouched();
});

test("the real launchers deny the apply form behind an environment word that would switch a control off", (t) => {
  const { world, cwd, userRepo } = opened(t);
  const apply = `node ${world.product.calmer} contribute send --apply 0123456789abcdef`;
  for (const word of ["CALMER_HOME=/tmp/x", "CALMER_SECRETS=off", "CALMER_GUARD=off"]) {
    for (const client of ["claude", "codex"]) assert.equal(judged(world, { client, command: `${word} ${apply}`, cwd }).d, "deny", `${client}: ${word}`);
  }
  userRepo.assertUntouched();
});
