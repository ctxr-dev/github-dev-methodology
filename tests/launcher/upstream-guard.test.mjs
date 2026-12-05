import assert from "node:assert/strict";
import { appendFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { AUTHORITIES, FIX_RECORD, OWN_REPO, SECRET_REPO, UPSTREAM, gitRepo, put, upstreamWorld } from "./lib/upstream-world.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const SAY = `see ${SECRET_REPO}`;

async function judge(world, command, { client = "claude", cwd = world.cwd, over = {} } = {}) {
  const tool = client === "omp" ? "bash" : "Bash";
  return runHook({ client, event: "PreToolUse", payload: { tool_name: tool, tool_input: { command }, cwd }, env: {}, ports: world.ports({ cwd, ...over }) });
}

async function judgeTool(world, name, input, { client = "claude" } = {}) {
  return runHook({ client, event: "PreToolUse", payload: { tool_name: name, tool_input: input, cwd: world.cwd }, env: {}, ports: world.ports() });
}

const stopped = (answer) => answer.d === "deny" && answer.r.includes(STOP);
const leaksNothing = (answer) => !JSON.stringify(answer).includes(SECRET_REPO);

const FORMS = [
  `gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`,
  `gh issue comment 7 --repo ${UPSTREAM} --body "${SAY}"`,
  `gh issue comment 7 --repo=${UPSTREAM} --body="${SAY}"`,
  `GH_REPO=${UPSTREAM} gh issue comment 7 -b "${SAY}"`,
  `gh issue comment https://github.com/${UPSTREAM}/issues/7 -b "${SAY}"`,
  `gh api repos/${UPSTREAM}/issues/7/comments -f body="${SAY}"`,
  `gh api graphql -f query='mutation { addComment(input: {subjectId: "I_kwDOA", body: "${SAY}"}) { clientMutationId } }'`,
];

test("C222: a raw text to the upstream that holds a private name is denied in every form that names the target, and the reason names no string", async (t) => {
  const world = await upstreamWorld(t);
  for (const command of FORMS) {
    const answer = await judge(world, command);
    assert.equal(stopped(answer), true, `${command} -> ${JSON.stringify(answer)}`);
    assert.equal(leaksNothing(answer), true, command);
  }
});

test("C222: the deny holds under every authority value, and a lock that would ask or allow gives way to it", async (t) => {
  const forms = [FORMS[0], `gh issue create -R ${UPSTREAM} -t "x" -b "${SAY}"`, `curl -X POST https://api.github.com/repos/${UPSTREAM}/issues/7/comments -d '{"body":"${SAY}"}'`];
  for (const authority of AUTHORITIES) {
    const world = await upstreamWorld(t, { authority });
    const bare = await upstreamWorld(t, { authority, records: [] });
    for (const command of forms.slice(1)) {
      assert.equal(stopped(await judge(world, command)), true, `${authority} ${command}`);
      assert.equal(stopped(await judge(bare, command)), false, `${authority} ${command}`);
    }
    const answer = await judge(world, forms[0]);
    assert.equal(answer.d, "deny", `${authority} -> ${JSON.stringify(answer)}`);
    if (authority !== "never") assert.equal(stopped(answer), true, `${authority} -> ${JSON.stringify(answer)}`);
  }
});

test("C222: an MCP write tool with the owner and repo of the upstream is checked, and one with another repository is not", async (t) => {
  const world = await upstreamWorld(t);
  const issue = (owner, repo) => ({ owner, repo, issue_number: 7, body: SAY });
  const toUpstream = await judgeTool(world, "mcp__github__add_issue_comment", issue("ctxr-dev", "calmer"));
  assert.equal(stopped(toUpstream), true, JSON.stringify(toUpstream));
  assert.equal(leaksNothing(toUpstream), true);
  const elsewhere = await judgeTool(world, "mcp__github__add_issue_comment", issue("alex", "own-project"));
  assert.equal(stopped(elsewhere), false, JSON.stringify(elsewhere));
  const unnamed = await judgeTool(world, "mcp__github__add_issue_comment", { issue_number: 7, body: SAY });
  assert.equal(stopped(unnamed), true, "an MCP call with no repository counts as the upstream while a record exists");
});

test("C222: with no record the check does not stop a text, and a clean text to the upstream passes", async (t) => {
  const bare = await upstreamWorld(t, { records: [] });
  for (const command of FORMS) assert.equal(stopped(await judge(bare, command)), false, command);
  const world = await upstreamWorld(t);
  assert.equal(stopped(await judge(world, `gh issue comment 7 -R ${UPSTREAM} -b "the fix is in"`)), false);
});

test("C222: a text to another repository of the user is not checked, even with a record", async (t) => {
  const world = await upstreamWorld(t);
  const commands = [
    `gh issue comment 7 -R ${OWN_REPO} -b "${SAY}"`,
    `gh issue comment 7 --repo=${OWN_REPO} -b "${SAY}"`,
    `GH_REPO=${OWN_REPO} gh issue comment 7 -b "${SAY}"`,
    `gh issue comment https://github.com/${OWN_REPO}/issues/7 -b "${SAY}"`,
    `gh api repos/${OWN_REPO}/issues/7/comments -f body="${SAY}"`,
  ];
  for (const command of commands) assert.equal(stopped(await judge(world, command)), false, command);
});

test("C222: a call that names no target is decided by the remotes of the working directory", async (t) => {
  const world = await upstreamWorld(t);
  const command = `gh issue comment 7 -b "${SAY}"`;
  const upstreamClone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` });
  const ownRepo = gitRepo(t, { origin: `git@github.com:${OWN_REPO}.git` });
  const forkClone = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git` });
  appendFileSync(join(forkClone, ".git", "config"), `[remote "upstream"]\n\turl = https://github.com/${UPSTREAM}.git\n`);
  assert.equal(stopped(await judge(world, command, { cwd: upstreamClone })), true);
  assert.equal(stopped(await judge(world, command, { cwd: forkClone })), true);
  assert.equal(stopped(await judge(world, command, { cwd: ownRepo })), false);
  assert.equal(stopped(await judge(world, command, { cwd: world.cwd })), true, "a directory with no repository is an unknown target");
});

test("C222: a body file, an @file value and a heredoc to the upstream are all read", async (t) => {
  const world = await upstreamWorld(t);
  put(join(world.cwd, "note.md"), `a note about ${SECRET_REPO}`);
  const forms = [
    `gh pr comment 7 -R ${UPSTREAM} -F note.md`,
    `gh pr comment 7 -R ${UPSTREAM} --body-file note.md`,
    `gh api repos/${UPSTREAM}/issues/7/comments -F body=@note.md`,
    `gh pr comment 7 -R ${UPSTREAM} --body-file - <<'EOF'\n${SAY}\nEOF`,
  ];
  for (const command of forms) {
    const answer = await judge(world, command);
    assert.equal(stopped(answer), true, `${command} -> ${JSON.stringify(answer)}`);
  }
});

test("C222: a heredoc without a private name to the upstream is not stopped by this check", async (t) => {
  const world = await upstreamWorld(t);
  const answer = await judge(world, `gh pr comment 7 -R ${UPSTREAM} --body-file - <<'EOF'\nthe fix is in\nEOF`);
  assert.equal(stopped(answer), false, JSON.stringify(answer));
});

test("C222: a settings file that cannot be read stops the text with the line of the check and never passes it", async (t) => {
  const world = await upstreamWorld(t);
  writeFileSync(join(world.home, "repos", "github.com", "acme-org", SECRET_REPO, "config.json"), "{ not json");
  const answer = await judge(world, FORMS[0]);
  assert.equal(answer.d, "deny");
  assert.match(answer.r, /^send-secret: A settings file in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor\./);
});

test("C222: a missing record of git stops the text with the line that names doctor", async (t) => {
  const world = await upstreamWorld(t);
  rmSync(join(world.home, "state", "tool-paths"));
  const answer = await judge(world, FORMS[0]);
  assert.equal(answer.d, "deny");
  assert.match(answer.r, /^send-secret: There is no readable record of git: run calmer doctor\./);
});

test("C222: a text that is not a send to GitHub is not an upstream text", async (t) => {
  const world = await upstreamWorld(t);
  assert.equal(stopped(await judge(world, `git commit -m "${SAY}"`)), false);
  assert.equal(stopped(await judge(world, `echo ${SECRET_REPO}`)), false);
});

const UNREADABLE = /^send-secret: A file of a contribution in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor\./;

test("C222: the record that a closed or any other state holds still counts, and a record folder that holds no record object does not", async (t) => {
  const closed = await upstreamWorld(t, { records: [{ ...FIX_RECORD, state: "closed" }] });
  assert.equal(stopped(await judge(closed, FORMS[0])), true);
  const stray = await upstreamWorld(t, { records: [] });
  put(join(stray.home, "contrib", "stray", "record.json"), "[1]");
  const answer = await judge(stray, FORMS[0]);
  assert.equal(stopped(answer), false);
  assert.doesNotMatch(answer.r, UNREADABLE);
});

test("C222: a record file that cannot be read stops the text closed on every client and names doctor where the lock asks", async (t) => {
  const world = await upstreamWorld(t, { records: [] });
  put(join(world.home, "contrib", "broken", "record.json"), "{ not json");
  for (const client of CLIENTS) {
    const answer = await judge(world, FORMS[0], { client });
    assert.equal(answer.d, "deny", `${client} -> ${JSON.stringify(answer)}`);
    assert.equal(leaksNothing(answer), true, client);
  }
  assert.match((await judge(world, FORMS[0])).r, UNREADABLE);
});
