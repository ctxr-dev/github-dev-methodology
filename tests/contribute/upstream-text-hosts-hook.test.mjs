import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { OWN_REPO, SECRET_REPO, UPSTREAM, gitRepo, upstreamWorld } from "../launcher/lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const SAY = `see ${SECRET_REPO}`;
const FORMER = `ctxr-dev/${["github", "dev", "methodology"].join("-")}`;
const stopped = (answer) => answer.d === "deny" && answer.r.includes(STOP);

const bash = (world, command, cwd) => runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command }, cwd }, env: {}, ports: world.ports({ cwd }) });

const NAMED_FROM_AN_OWN_CLONE = Object.freeze([
  `gh issue comment 7 -R www.github.com/${UPSTREAM} -b "${SAY}"`,
  `gh issue comment 7 --repo github.com/${UPSTREAM} -b "${SAY}"`,
  `curl -X POST https://www.github.com/${UPSTREAM}/issues/7/comments -d "${SAY}"`,
  `curl -X POST https://user@github.com/${UPSTREAM}/issues/7/comments -d "${SAY}"`,
  `curl -X POST https://x.github.com/${UPSTREAM}/issues/7/comments -d "${SAY}"`,
  `curl -X POST https://github.com:443/${UPSTREAM}/issues/7/comments -d "${SAY}"`,
  `curl -X POST https://github.com/ctxr-dev%2Fcalmer/issues/7/comments -d "${SAY}"`,
  `curl -X POST https://x.github.com/ -d "${SAY}"`,
  `gh api https://www.github.com/repos/${UPSTREAM}/issues/7/comments -f body="${SAY}"`,
  `gh issue comment 7 -R ${FORMER} -b "${SAY}"`,
  `gh api repos/${FORMER}/issues/7/comments -f body="${SAY}"`,
  `curl -X POST https://github.com/${FORMER}/issues/7/comments -d "${SAY}"`,
]);

const CLONE_ORIGINS = Object.freeze([
  "ssh://git@ssh.github.com:443/ctxr-dev/calmer.git",
  "git@ssh.github.com:ctxr-dev/calmer.git",
  "https://www.github.com/ctxr-dev/calmer.git",
  "https://x.github.com/ctxr-dev/calmer",
  `https://github.com/${FORMER}.git`,
]);

const NAMING_AN_OWN_REPOSITORY = Object.freeze([
  `gh issue comment 7 -R www.github.com/${OWN_REPO} -b "${SAY}"`,
  `gh issue comment 7 --repo x.github.com/${OWN_REPO} -b "${SAY}"`,
  `curl -X POST https://www.github.com/${OWN_REPO}/issues/7/comments -d "${SAY}"`,
  `curl -X POST https://x.github.com/${OWN_REPO}/issues/7/comments -d "${SAY}"`,
  `gh api https://www.github.com/repos/${OWN_REPO}/issues/7/comments -f body="${SAY}"`,
]);

test("a text with a private name is stopped when the target is the upstream on any spelling of its host, or by its former name", async (t) => {
  const world = await upstreamWorld(t);
  const ownClone = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git` });
  for (const command of NAMED_FROM_AN_OWN_CLONE) {
    const answer = await bash(world, command, ownClone);
    assert.equal(stopped(answer), true, `${command} -> ${JSON.stringify(answer)}`);
  }
  const upstreamClone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` });
  for (const command of NAMING_AN_OWN_REPOSITORY) {
    const answer = await bash(world, command, upstreamClone);
    assert.equal(stopped(answer), false, `${command} -> ${JSON.stringify(answer)}`);
  }
});

test("a text with a private name is stopped from a clone whose origin is the upstream on any spelling, with no repository named", async (t) => {
  const world = await upstreamWorld(t);
  for (const origin of CLONE_ORIGINS) {
    const clone = gitRepo(t, { origin });
    const answer = await bash(world, `gh issue comment 7 -b "${SAY}"`, clone);
    assert.equal(stopped(answer), true, `${origin} -> ${JSON.stringify(answer)}`);
  }
});
