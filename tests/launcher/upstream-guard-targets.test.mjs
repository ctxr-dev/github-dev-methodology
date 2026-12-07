import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { OWN_REPO, SECRET_REPO, UPSTREAM, gitRepo, upstreamWorld } from "./lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const SAY = `see ${SECRET_REPO}`;
const PAIR = `acme-org/${SECRET_REPO}`;
const stopped = (answer) => answer.d === "deny" && answer.r.includes(STOP);

const bash = (world, command, cwd = world.cwd) => runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command }, cwd }, env: {}, ports: world.ports({ cwd }) });
const tool = (world, name, input) => runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: name, tool_input: input, cwd: world.cwd }, env: {}, ports: world.ports() });

test("C222: a title, a body or a payload that looks like owner/repo is a text and never the target", async (t) => {
  const world = await upstreamWorld(t);
  const upstreamClone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` });
  const commands = [
    `gh issue comment 7 -b "${PAIR}"`,
    `gh issue comment 7 --body="${PAIR}"`,
    `gh issue create -t "${PAIR}" -b "the fix is in"`,
    `gh api repos/${UPSTREAM}/issues/7/comments -f body="${PAIR}"`,
    `curl -X POST https://api.github.com/repos/${UPSTREAM}/issues/7/comments -d "${PAIR}"`,
  ];
  for (const command of commands) {
    const answer = await bash(world, command, upstreamClone);
    assert.equal(stopped(answer), true, `${command} -> ${JSON.stringify(answer)}`);
  }
  assert.equal(stopped(await bash(world, `gh issue comment 7 -R ${OWN_REPO} -b "${PAIR}"`, upstreamClone)), false);
});

test("C222: an MCP call that is not a GitHub send is not an upstream text, with a record or not", async (t) => {
  const world = await upstreamWorld(t);
  const recall = { scopes: [world.acct], query: SAY };
  assert.equal(stopped(await tool(world, "mcp__memory__recall", recall)), false);
  assert.equal(stopped(await tool(world, "mcp__github__search_code", { q: SAY })), false);
  assert.equal(stopped(await tool(world, "mcp__github__get_issue", { owner: "ctxr-dev", repo: "calmer", issue_number: 7 })), false);
});

test("C222: a GitHub MCP call that writes and names no repository counts as the upstream, and so does a call with the upstream's fields", async (t) => {
  const world = await upstreamWorld(t);
  assert.equal(stopped(await tool(world, "mcp__github__create_issue", { title: "x", body: SAY })), true);
  assert.equal(stopped(await tool(world, "mcp__github__create_issue", { owner: "alex", repo: "own-project", title: "x", body: SAY })), false);
  assert.equal(stopped(await tool(world, "mcp__other__post_note", { owner: "ctxr-dev", repo: "calmer", body: SAY })), true);
});

test("C222: a heredoc on the command that sends is read in every form, and a heredoc for another repository is not", async (t) => {
  const world = await upstreamWorld(t);
  const upstreamClone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` });
  const forms = [
    `gh issue comment 7 -R ${UPSTREAM} --body-file=- <<EOF\n${SAY}\nEOF`,
    `gh issue comment 7 -R ${UPSTREAM} -F - <<-EOF\n\t${SAY}\n\tEOF`,
    `curl -X POST https://api.github.com/repos/${UPSTREAM}/issues/7/comments -d @- <<'EOF'\n{"body":"${SAY}"}\nEOF`,
  ];
  for (const command of forms) assert.equal(stopped(await bash(world, command)), true, command);
  assert.equal(stopped(await bash(world, `gh issue comment 7 -F - <<'EOF'\n${SAY}\nEOF`, upstreamClone)), true);
  assert.equal(stopped(await bash(world, `gh issue comment 7 -R ${OWN_REPO} -F - <<'EOF'\n${SAY}\nEOF`)), false);
  assert.equal(stopped(await bash(world, `gh issue comment 7 -R ${UPSTREAM} -F - <<'EOF'\nthe fix is in\nEOF`)), false);
});

test("C222: a heredoc that is piped or shares the line with a send never passes as allowed", async (t) => {
  const world = await upstreamWorld(t);
  const piped = `cat <<'EOF' | gh issue comment 7 -R ${UPSTREAM} -F -\n${SAY}\nEOF`;
  const written = `cat > note.md <<'EOF'\n${SAY}\nEOF\ngh issue comment 7 -R ${UPSTREAM} -F note.md`;
  for (const command of [piped, written]) assert.equal((await bash(world, command)).d, "deny", command);
});

test("C222: an inline GH_REPO names the target even when the working directory belongs to another repository", async (t) => {
  const world = await upstreamWorld(t);
  const ownClone = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git` });
  const upstreamClone = gitRepo(t, { origin: `https://github.com/${UPSTREAM}.git` });
  assert.equal(stopped(await bash(world, `GH_REPO=${UPSTREAM} gh issue comment 7 -b "${SAY}"`, ownClone)), true);
  assert.equal(stopped(await bash(world, `GH_REPO=${OWN_REPO} gh issue comment 7 -b "${SAY}"`, upstreamClone)), false);
});

test("C222: an attached -R names the target from an own-repository working directory, and an attached value that cannot be mapped counts as the upstream", async (t) => {
  const world = await upstreamWorld(t);
  const ownClone = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git` });
  const stoppedFrom = async (command) => stopped(await bash(world, command, ownClone));
  assert.equal(await stoppedFrom(`gh issue comment 7 -R${UPSTREAM} -b "${SAY}"`), true);
  assert.equal(await stoppedFrom(`gh issue comment 7 -R=${UPSTREAM} -b "${SAY}"`), true);
  assert.equal(await stoppedFrom(`gh issue comment 7 -R"$TARGET" -b "${SAY}"`), true);
  assert.equal(await stoppedFrom(`gh issue comment 7 -R${OWN_REPO} -b "${SAY}"`), false);
});
