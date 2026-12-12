import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { AUTHORITIES, OWN_REPO, SECRET_REPO, UPSTREAM, gitRepo, upstreamWorld } from "../launcher/lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const SAY = `see ${SECRET_REPO}`;
const PAIR = `acme-org/${SECRET_REPO}`;
const stopped = (answer) => answer.d === "deny" && answer.r.includes(STOP);

const bash = (world, command, cwd) => runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command }, cwd }, env: {}, ports: world.ports({ cwd }) });

const DECOYS = [
  `gh issue create --label kind/bug --title t --body "${SAY}"`,
  `gh pr create --head fix/x --base main --title t --body "${SAY}"`,
  `gh pr create --base release/1.2 --title t --body "${SAY}"`,
  `gh pr edit 7 --add-reviewer acme-org/review-team --body "${SAY}"`,
  `gh issue close 7 -c "${PAIR}"`,
  `gh issue close 7 --comment "${PAIR}"`,
  `gh pr close 7 -c "${PAIR}"`,
  `gh issue create --label repos/acme-org/review-team --title t --body "${SAY}"`,
  `gh issue create --label https://github.com/acme-org/review-team --title t --body "${SAY}"`,
  `gh api 'repos/{owner}/{repo}/issues/7/comments' -f body="${SAY}" --jq repos/alex/own-project`,
  `gh api repositories/123/issues/7/comments -f body="${SAY}" --jq repos/alex/own-project`,
];

test("H1: a word shaped like owner/repo in a flag value never hides the upstream, under every authority", async (t) => {
  for (const authority of AUTHORITIES) {
    const world = await upstreamWorld(t, { authority });
    const upstreamClone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` });
    for (const command of DECOYS) {
      const answer = await bash(world, command, upstreamClone);
      if (authority === "never") assert.equal(answer.d, "deny", command);
      else assert.equal(stopped(answer), true, `${authority}: ${command} -> ${JSON.stringify(answer)}`);
    }
  }
});

test("H1: the same decoy words do not stop a call whose target is an own repository", async (t) => {
  const world = await upstreamWorld(t);
  const ownClone = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git` });
  const upstreamClone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` });
  for (const command of DECOYS.slice(0, 4)) assert.equal(stopped(await bash(world, command, ownClone)), false, command);
  for (const command of DECOYS.slice(0, 4)) assert.equal(stopped(await bash(world, command.replace(" --", ` -R ${OWN_REPO} --`), upstreamClone)), false, command);
  assert.equal(stopped(await bash(world, `GH_REPO=${OWN_REPO} gh pr edit 7 --add-reviewer acme-org/review-team --body "${SAY}"`, upstreamClone)), false);
  assert.equal(stopped(await bash(world, `gh repo edit ${OWN_REPO} --homepage docs/site --description "${SAY}"`, upstreamClone)), false);
});

test("H1: the real target still stops when a decoy sits next to it", async (t) => {
  const world = await upstreamWorld(t);
  const ownClone = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git` });
  const commands = [
    `gh issue create -R ${UPSTREAM} --label kind/bug --title t --body "${SAY}"`,
    `GH_REPO=${UPSTREAM} gh pr create --head fix/x --base release/1.2 --title t --body "${SAY}"`,
    `gh issue comment https://github.com/${UPSTREAM}/issues/7 --add-reviewer acme-org/review-team --body "${SAY}"`,
    `gh repo edit --homepage docs/site --description "${SAY}" ${UPSTREAM}`,
  ];
  for (const command of commands) assert.equal(stopped(await bash(world, command, ownClone)), true, command);
});
