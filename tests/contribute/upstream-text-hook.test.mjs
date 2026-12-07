import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { OWN_REPO, SECRET_REPO, UPSTREAM, gitRepo, upstreamWorld } from "../launcher/lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const UNMAPPED_FORMS = [
  (text) => `curl -X POST https://api.github.com/repositories/1234/issues/7/comments -d "${text}"`,
  (text) => `curl -X POST https://api.github.com/user/repos -d "${text}"`,
  (text) => `gh api repositories/1234/issues/7/comments -f body="${text}"`,
  (text) => `gh api user/repos -f name="${text}"`,
];

const answerOf = async (world, cwd, command) => {
  const { d, r } = await runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command }, cwd }, env: {}, ports: world.ports({ cwd }) });
  return { decision: d, reason: String(r ?? "") };
};

const directoriesOf = (t, world) => ({
  "a directory with no remote": world.cwd,
  "a clone of an own repository": gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git` }),
  "a clone of the upstream": gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` }),
});

test("C222: a text with a private repository name sent to a target that cannot be mapped is denied from every working directory", async (t) => {
  const world = await upstreamWorld(t);
  for (const [label, cwd] of Object.entries(directoriesOf(t, world))) {
    for (const form of UNMAPPED_FORMS) {
      const command = form(`see ${SECRET_REPO}`);
      const answer = await answerOf(world, cwd, command);
      assert.equal(answer.decision, "deny", `${label}: ${command}`);
      assert.ok(answer.reason.includes(STOP), `${label}: ${command}`);
    }
  }
});

test("C222: the same targets are not stopped by the private-strings check when the text holds no private name", async (t) => {
  const world = await upstreamWorld(t);
  for (const [label, cwd] of Object.entries(directoriesOf(t, world))) {
    for (const form of UNMAPPED_FORMS) {
      const command = form("see the docs");
      const answer = await answerOf(world, cwd, command);
      assert.ok(!answer.reason.includes(STOP), `${label}: ${command}`);
    }
  }
});

test("C222: a target that maps to an own repository is not judged as an upstream text, whatever the working directory", async (t) => {
  const world = await upstreamWorld(t);
  const command = `curl -X POST https://api.github.com/repos/${OWN_REPO}/issues/7/comments -d "see ${SECRET_REPO}"`;
  for (const [label, cwd] of Object.entries(directoriesOf(t, world))) {
    const answer = await answerOf(world, cwd, command);
    assert.ok(!answer.reason.includes(STOP), `${label}: ${command}`);
  }
});
