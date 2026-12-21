import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { createOutbound } from "../../plugins/calmer/skills/calmer/scripts/clients/secret-hooks.mjs";
import { OWN_REPO, SECRET_REPO, UPSTREAM, gitRepo, upstreamWorld } from "./lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const SAY = `see ${SECRET_REPO}`;
const CLIENTS = Object.freeze([["claude", "Bash"], ["codex", "Bash"], ["omp", "bash"]]);
const ask = (command) => ({ class: "gh-text", id: "gh-issue-comment", text: command, tiers: [1, 2] });
const anchored = (verdict) => verdict.kind === "anchored" && verdict.reason.includes(STOP);

function sends(clone, own) {
  return [
    `GIT_DIR=${clone}/.git gh issue comment 7 -b "${SAY}"`,
    `GIT_WORK_TREE=${clone} gh issue comment 7 -b "${SAY}"`,
    `GIT_COMMON_DIR=${clone}/.git gh issue comment 7 -b "${SAY}"`,
    `env GIT_DIR=${clone}/.git gh issue comment 7 -b "${SAY}"`,
    `GIT_DIR=${clone}/.git nohup gh issue comment 7 -b "${SAY}"`,
    `bash -c 'GIT_DIR=${clone}/.git gh issue comment 7 -b "see ${SECRET_REPO}"'`,
    `GH_REPO=${UPSTREAM} nohup gh issue comment 7 -b "${SAY}"`,
    `GIT_DIR="$FOLDER" gh issue comment 7 -b "${SAY}"`,
    `GIT_DIR=${own}/missing/.git gh issue comment 7 -b "${SAY}"`,
    `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.url GIT_CONFIG_VALUE_0=https://github.com/${UPSTREAM}.git gh issue comment 7 -b "${SAY}"`,
  ];
}

test("a private name in a text is stopped when a folder or repository variable aims the call at the upstream", async (t) => {
  const world = await upstreamWorld(t);
  const clone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git`, label: "clone" });
  const own = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git`, label: "own" });
  for (const [client] of CLIENTS) {
    const outbound = createOutbound({ client, ports: world.ports({ cwd: own }) });
    for (const text of sends(clone, own)) assert.equal(anchored(await outbound(ask(text))), true, `${client}: ${text}`);
  }
});

test("a variable that names a repository of the user is not read as the upstream", async (t) => {
  const world = await upstreamWorld(t);
  const own = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git`, label: "own" });
  const other = gitRepo(t, { origin: "https://github.com/alex/other-app.git", label: "other" });
  const outbound = createOutbound({ client: "claude", ports: world.ports({ cwd: own }) });
  for (const text of [`GIT_DIR=${other}/.git gh issue comment 7 -b "${SAY}"`, `GIT_WORK_TREE=${other} gh issue comment 7 -b "${SAY}"`]) {
    assert.deepEqual(await outbound(ask(text)), { kind: "clean" }, text);
  }
});

test("the hook answers a send aimed by a folder variable at the upstream clone as it answers the same send named with the upstream flag, on every client", async (t) => {
  const world = await upstreamWorld(t);
  const clone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git`, label: "clone" });
  const own = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git`, label: "own" });
  const answer = async (client, tool, command) => {
    const payload = { session_id: "sess-1", hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, cwd: own, permission_mode: "default" };
    const { d, r } = await runHook({ client, event: "PreToolUse", payload, env: {}, ports: world.ports({ cwd: own }) });
    return { d, r };
  };
  for (const [client, tool] of CLIENTS) {
    const control = await answer(client, tool, `gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`);
    assert.equal(control.d, "deny", `${client}: ${JSON.stringify(control)}`);
    assert.deepEqual(await answer(client, tool, `GIT_DIR=${clone}/.git gh issue comment 7 -b "${SAY}"`), control, client);
  }
  const claude = await answer("claude", "Bash", `GIT_DIR=${clone}/.git gh issue comment 7 -b "${SAY}"`);
  assert.equal(claude.r.includes(STOP), true, claude.r);
});

test("a long send is read like a short one: stopped when a variable aims it at the upstream, clean when it aims it at another repository of the user", async (t) => {
  const world = await upstreamWorld(t);
  const clone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git`, label: "clone" });
  const own = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git`, label: "own" });
  const other = gitRepo(t, { origin: "https://github.com/alex/other-app.git", label: "other" });
  const outbound = createOutbound({ client: "claude", ports: world.ports({ cwd: own }) });
  const padded = `${SAY} ${"x ".repeat(10000)}`;
  assert.equal(anchored(await outbound(ask(`GIT_DIR=${clone}/.git gh issue comment 7 -b "${padded}"`))), true);
  assert.deepEqual(await outbound(ask(`GIT_DIR=${other}/.git gh issue comment 7 -b "${padded}"`)), { kind: "clean" });
});

test("a send in a call that the reader cannot read to the end is checked like a send to the upstream", async (t) => {
  const world = await upstreamWorld(t);
  const own = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git`, label: "own" });
  const outbound = createOutbound({ client: "claude", ports: world.ports({ cwd: own }) });
  const nest = `${"$(echo ".repeat(40)}x${")".repeat(40)}`;
  for (const tail of [`echo ${nest}`, "echo 'x"]) assert.equal(anchored(await outbound(ask(`gh issue comment 7 -b "${SAY}"; ${tail}`))), true, tail.slice(0, 30));
  assert.deepEqual(await outbound(ask(`gh issue comment 7 -b "${SAY}"; echo $(echo x)`)), { kind: "clean" });
});
